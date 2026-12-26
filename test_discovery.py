"""Exercise discovery with a local, disposable ROS 2 graph."""
import os
import threading
import time
import unittest

os.environ.update(ROS_DOMAIN_ID='184', ROS_AUTOMATIC_DISCOVERY_RANGE='LOCALHOST',
                  ROS_STATIC_PEERS='')

from example_interfaces.action import Fibonacci
from example_interfaces.msg import String
from example_interfaces.srv import Trigger
import rclpy
from rclpy.action import ActionServer
from discover import scan


class DiscoveryTest(unittest.TestCase):
    def test_inventory(self):
        rclpy.init()
        self.addCleanup(rclpy.try_shutdown)
        node = rclpy.create_node('inventory_fixture', namespace='/test')
        self.addCleanup(node.destroy_node)
        observer = rclpy.create_node('_inventory_test', start_parameter_services=False)
        self.addCleanup(observer.destroy_node)
        node.create_publisher(String, 'state', 1)
        node.create_subscription(String, 'state', lambda msg: None, 1)
        node.create_service(Trigger, 'inspect', lambda req, res: res)
        action = ActionServer(node, Fibonacci, 'calculate', lambda goal: Fibonacci.Result())
        self.addCleanup(action.destroy)
        node.declare_parameter('limit', 12)
        executor = rclpy.executors.SingleThreadedExecutor()
        executor.add_node(node)
        worker = threading.Thread(target=executor.spin)
        worker.start()
        self.addCleanup(worker.join)
        self.addCleanup(executor.shutdown)
        clients = {}
        for attempt in range(12):
            time.sleep(.25)
            result = scan(observer, clients)
            if any(row['name'] == 'limit' for row in result['parameters']):
                break
        name = '/test/inventory_fixture'
        self.assertIn(dict(name=name, instances=1), result['nodes'])
        self.assertNotIn(observer.get_fully_qualified_name(), [n['name'] for n in result['nodes']])
        self.assertIn(dict(name='/test/state', type=['example_interfaces/msg/String'],
                           publishers=[name], subscribers=[name]), result['topics'])
        self.assertIn(dict(name='/test/inspect', type=['example_interfaces/srv/Trigger'],
                           servers=[name]), result['services'])
        self.assertIn(dict(name='/test/calculate', type=['example_interfaces/action/Fibonacci'],
                           servers=[name]), result['actions'])
        self.assertIn(dict(name='limit', node=name, value='12'), result['parameters'])


if __name__ == '__main__':
    unittest.main()
