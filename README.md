# Suitable ROS 2 Dashboard

Inspect ROS 2 topics, actions, nodes, services and parameters. Replay the 3D room and its knowledge graph together.

## Quickstart

Requires Git, Node.js 18.18+ and npm. You can try the example without a robot.

```bash
git clone https://github.com/Dorteel/suitable-ros2-dashboard.git
cd suitable-ros2-dashboard && npm ci --ignore-scripts
npm start
```

Open [the dashboard](http://127.0.0.1:4177/), select **Example** and press **▶**. For live runs, [connect the dashboard to the agent’s submission folder](GUIDE.md#watch-an-experiment).

## Starting prompt

Open a fresh clone of [suitable-ros2-experiments](https://github.com/Dorteel/suitable-ros2-experiments) in a new agent session. When the robot and ROS 2 are ready, paste the contents of the clone’s [prompt.md](https://github.com/Dorteel/suitable-ros2-experiments/blob/main/prompt.md) as the first message.
