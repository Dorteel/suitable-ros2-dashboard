# suitable-ros2-dashboard

Inspect ROS 2 interfaces and replay a segmented room and its RDF knowledge graph in one 3D view. The dashboard runs locally on the operator's machine. No robot is needed for the synthetic example.

## Try it with Node.js

Use Node.js 18.18 or newer and npm. Tested on Ubuntu with Node.js 24 and ROS 2 Jazzy.

```bash
git clone https://github.com/Dorteel/suitable-ros2-dashboard.git
cd suitable-ros2-dashboard
npm ci --ignore-scripts
npm start -- --offline
```

Open [the dashboard](http://127.0.0.1:4177/), choose **Example** and press **▶**. The five example snapshots and sample inventory stay separate from the live archive. Use Ctrl+C to stop the server. Omit `--offline` to enable discovery.

## Install as a ROS 2 package

Build the dashboard in an operator workspace. The initial build uses npm to install locked production dependencies under the build directory. It needs registry access or a populated npm cache.

```bash
source /opt/ros/jazzy/setup.bash
mkdir -p ~/dashboard_ws/src
cd ~/dashboard_ws
git clone https://github.com/Dorteel/suitable-ros2-dashboard.git src/suitable-ros2-dashboard
colcon build --packages-select suitable_ros2_dashboard
source install/local_setup.bash
ros2 run suitable_ros2_dashboard dashboard
```

## Watch an experiment

Click **Connect folder**, paste the absolute path of the agent workspace or its `submission` directory and click **Connect and follow**. The header shows the watched path. Both files must exist. This changes every tab on this server. Each folder keeps a separate history. Restart with the same command line paths to restore a specific archive.

**Live run** follows the latest valid pair. Moving the slider pauses following. **Latest** resumes it. A warning appears for missing files or changes waiting for a ready marker.

For the [Suitable ROS 2 starter](https://github.com/Dorteel/suitable-ros2-experiments), run the following in a shell with the dashboard installed. Replace the paths with the local checkout of the agent's workspace and a fresh operator archive.

```bash
ROS_DOMAIN_ID=42 ros2 run suitable_ros2_dashboard dashboard \
  /path/to/agent-workspace/submission /path/to/operator/history/run-01
```

The same options work with `npm start --` in the dashboard checkout or with the installed `suitable-ros2-dashboard` command.

```text
suitable-ros2-dashboard [--offline] [--port NUMBER] [SUBMISSION [HISTORY]]
```

- The server binds to 127.0.0.1. Use `--port 4178` or `PORT=4178` if 4177 is busy.
- Without a submission path, the dashboard creates an empty pair under `$XDG_STATE_HOME/suitable-ros2-dashboard/submission`. The default state root is `~/.local/state`. The dashboard reads an explicit submission directory without writing to it.
- By default each submission path has a separate history under the state directory. Use a fresh history for each trial, even if you reuse a checkout. Resume by providing the same paths. Use one server per history.
- Keep the operator archive and tools outside agent access. No GitHub credentials or remote polling are needed. The dashboard watches local files.
- To install a local CLI from a source checkout, use `npm pack` and `npm install --global ./suitable-ros2-dashboard-0.1.0.tgz`.

## ROS 2 inventory

- The top half lists discovered topics, action servers, nodes, service servers and exposed parameters. Filter across all five columns or select an entry for its details. Discovery does not confirm that messages are arriving.
- The observer reads the local ROS 2 graph and calls parameter list and get services every few seconds. It excludes itself. Nodes with duplicate names are grouped and their parameters are skipped because the owner would be ambiguous.
- The inventory stays current during map playback. Parameter values are visible locally and stay out of the archive. Keep the dashboard on the operator workstation.
- The observer uses a sourced ROS 2 environment or falls back to the system Jazzy installation. It defaults to domain 42, Fast DDS and subnet discovery. Override these with `ROS_DOMAIN_ID`, `RMW_IMPLEMENTATION` and `ROS_AUTOMATIC_DISCOVERY_RANGE`. For offline review, run `npm start -- --offline`.

## Inferred workspace

- Drag to orbit the scene, Shift-drag to pan and scroll to zoom at the pointer. The orbit button rotates the view automatically. **Fit room** resets the camera. The diagonal arrows expand or restore the workspace.
- The point cloud, graph nodes and arrows share one 3D camera. Graph positions show relationships and have no physical meaning. Each segment points to a concept. When several concepts refer to the same segment, the arrow goes to the one covering the fewest segments. A shared concept appears once.
- Select a concept to highlight its segments and inspect its relationships. Select a linked name in the details to explore further. The view keeps labels facing the camera and hides some when space is tight. Graph links remain visible through the room.
- Switch between **RGB** and **Segments**. Use the page controls for larger graphs. Each page shows links between the concepts on that page.
- Use the slider to revisit a snapshot. Click **Latest** to follow new updates.

## Submission format

- `room.ply` has the following header and packed 19-byte vertices. Replace zero with the vertex count. Use metres, Z up, RGB bytes and stable unsigned segment IDs.

```text
ply
format binary_little_endian 1.0
element vertex 0
property float x
property float y
property float z
property uchar red
property uchar green
property uchar blue
property uint segment_id
end_header
```

- `knowledge.ttl` is RDF Turtle. Use `<urn:suit-up:segmentId>` to refer to an existing PLY segment. For example, with segments 3 and 4 present, a linked concept can be written as follows.

```turtle
@prefix suit: <urn:suit-up:> .
@prefix room: <urn:room:> .

room:desk suit:segmentId 3 .
room:display suit:segmentId 4 .
room:workspace suit:segmentId 3, 4 .
room:workspace room:includes room:desk, room:display .
```

## Capture an update

The first snapshot is empty. The agent updates both files, closes them and runs `touch submission/ready` from its workspace root. The evaluator checks the marker every 1.5 seconds, even with the browser closed. Keep both files stable until capture. Rapid updates can merge into one snapshot. Identical consecutive pairs are skipped.

For a manual capture, click **Take snapshot** while both files are stable. If validation fails, fix the files and mark them ready again. A graph may change while the geometry stays the same.

Each numbered directory contains the full PLY and Turtle files, parsed graph and metadata with the capture time and SHA-256 digest. The first directory is `000000`. The browser samples clouds over 140,000 points while retaining at least one point per segment. Use the download links for the full files.

## Verify

Run `npm test` after installing the dependencies, or `colcon test --packages-select suitable_ros2_dashboard` from the ROS workspace. To test all five inventory groups on a temporary localhost graph, source `/opt/ros/jazzy/setup.bash` and run `/usr/bin/python3 -B test_discovery.py`. The test uses ROS 2 domain 184.
