"""Read the ROS 2 graph and exposed parameters. Emit one JSON line per scan."""
import json
import os
import time
from collections import Counter
from functools import partial

import rclpy
from rcl_interfaces.srv import GetParameters, ListParameters
from rclpy.action import get_action_server_names_and_types_by_node
from rclpy.parameter import parameter_value_to_python


def request_all(node, clients, service, requests):
    pending = {}
    for parent, request in requests.items():
        client = clients[parent, service]
        if client.service_is_ready():
            pending[parent] = client.call_async(request)
    deadline = time.monotonic() + 0.8
    while time.monotonic() < deadline and any(not f.done() for f in pending.values()):
        rclpy.spin_once(node, timeout_sec=0.05)
    responses = {}
    for key, future in pending.items():
        if future.done() and not future.exception():
            responses[key] = future.result()
        else:
            future.cancel()
    return responses


def parameters(node, services, duplicates, clients):
    kinds = {'list_parameters': ListParameters, 'get_parameters': GetParameters}
    targets = {(name.rsplit('/', 1)[0], key) for name, info in services.items()
               for key, srv in kinds.items() if name.endswith('/' + key)
               and 'rcl_interfaces/srv/' + srv.__name__ in info['type']
               and name.rsplit('/', 1)[0] not in duplicates}
    for key in set(clients) - targets:
        node.destroy_client(clients.pop(key))
    for parent, key in targets - set(clients):
        clients[parent, key] = node.create_client(kinds[key], parent + '/' + key)
    lists = {parent: ListParameters.Request() for parent, key in targets if key == 'list_parameters'}
    names = request_all(node, clients, 'list_parameters', lists)
    reads = {p: GetParameters.Request(names=r.result.names) for p, r in names.items()
             if r.result.names and (p, 'get_parameters') in targets}
    values = request_all(node, clients, 'get_parameters', reads)
    result = []
    for parent, response in names.items():
        items = values[parent].values if parent in values else []
        for i, key in enumerate(response.result.names):
            value = 'Value unavailable'
            if i < len(items):
                value = str(parameter_value_to_python(items[i]))
            result.append(dict(name=key, node=parent, value=value))
    return result, len(lists) - len(names)


def scan(node, clients):
    names = node.get_node_names_and_namespaces()
    paths = [(ns.rstrip('/') + '/' + name, name, ns) for name, ns in names]
    counts = Counter(path for path, _, _ in paths)
    counts.pop(node.get_fully_qualified_name(), None)
    duplicates = {path for path, count in counts.items() if count > 1}
    topics, services, actions = {}, {}, {}
    sources = [
        (node.get_publisher_names_and_types_by_node, topics, 'publishers'),
        (node.get_subscriber_names_and_types_by_node, topics, 'subscribers'),
        (node.get_service_names_and_types_by_node, services, 'servers'),
        (partial(get_action_server_names_and_types_by_node, node), actions, 'servers'),
    ]
    for path, name, ns in sorted(set(paths)):
        if path not in counts:
            continue
        for query, group, role in sources:
            try:
                entries = query(name, ns)
            except RuntimeError:  # an endpoint exited during discovery
                continue
            for key, types in entries:
                row = group.setdefault(key, dict(name=key, type=[]))
                row['type'] = sorted(set(row['type'] + types))
                row.setdefault(role, []).append(path)
    params, missed = parameters(node, services, duplicates, clients)
    return dict(nodes=[dict(name=p, instances=n) for p, n in counts.items()],
                topics=list(topics.values()), services=list(services.values()),
                actions=list(actions.values()), parameters=params, missed=missed,
                duplicates=len(duplicates), domain=os.environ['ROS_DOMAIN_ID'])


def main():
    rclpy.init()
    node = rclpy.create_node('_suit_up_observer_' + str(os.getpid()),
                             enable_rosout=False, start_parameter_services=False)
    clients = {}
    try:
        time.sleep(0.8)
        while rclpy.ok():
            print(json.dumps(scan(node, clients)), flush=True)
            time.sleep(3)
    finally:
        node.destroy_node()
        rclpy.try_shutdown()


if __name__ == '__main__':
    main()
