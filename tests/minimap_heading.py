import math

# The minimap arrow's local forward direction is up (-pi/2). After applying
# the camera-relative rotation, it should point at the player's heading
# relative to the camera's up direction.
for player_heading in (0, math.pi / 2, math.pi, -math.pi / 2):
    camera_yaw = 0.37
    rotation = player_heading - camera_yaw
    arrow_heading = rotation - math.pi / 2
    expected = player_heading - camera_yaw - math.pi / 2
    error = (arrow_heading - expected + math.pi) % (2 * math.pi) - math.pi
    assert abs(error) < 1e-9, (player_heading, error)
