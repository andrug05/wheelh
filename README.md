# Wheel Heat — KOMBI panel indicator for BMW iDrive 7

MGU application for displaying the steering-wheel heating icon on the lower KOMBI panel area, beside the clock.

## Release 0.1.37

- `wheel_heat@0.1.37.mgu` — MGU application.
- `wheel_heat@0.1.37.tgz` — source package.
- `SHA256SUMS.txt` — checksums.

## Requirements

- BMW MGU / iDrive 7.
- The existing SpeedCAM app and its `cluster-render` service (the same service used by BMW Speed Camera Warning).
- `cluster-render >= 0.8.14`.

No additional SpeedCAM Cluster Service package or route helper is required. Wheel Heat connects directly to `/dev/shm/cluster-render/render.sock` through the bundled ClusterRender client, just like SpeedCAM.

## Behaviour

- Reads `SteeringWheelClimate.heatingState`.
- Shows the steering-wheel icon only while heating is active.
- The **Test** button shows it for 5 seconds.
- The **Show/Hide** button controls the indicator.
- Uses a transparent, cooperative, non-exclusive overlay.
- Does not change the PANEL route, install another daemon, or take over OEM KOMBI content.
- It does not control the steering-wheel heater.

## Installation

Install/update only `wheel_heat@0.1.37.mgu`. Keep your existing SpeedCAM installation unchanged. No need to reinstall SpeedCAM or its cluster-render service.

## Source

- App: [apps/wheel_heat](apps/wheel_heat/)
- ClusterRender client follows the API used by [andrug05/bmwcaminfo](https://github.com/andrug05/bmwcaminfo/tree/main/bmw-speed-camera-warning/apps/aurelm_speed_camera_warning).
