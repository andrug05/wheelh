# Wheel Heat — KOMBI panel indicator for BMW iDrive 7

MGU application for displaying the steering-wheel heating icon on the lower KOMBI panel area, beside the clock.

## Combined release

The GitHub release `v0.1.36-kombi-panel` contains both required parts:

- `wheel_heat@0.1.36.mgu` — MGU application.
- `speedcam-cluster@0.1.0.tgz` — PANEL route helper service.
- `wheel_heat@0.1.36.tgz` — source package.
- `SHA256SUMS.txt` — checksums.

## Requirements

- BMW MGU / iDrive 7.
- `cluster-render >= 0.8.14`.
- `mgu-deploy >= 0.7.0` for the SpeedCAM Cluster Service component.

Install the `speedcam-cluster@0.1.0.tgz` component first using the supported `mgu-deploy` component installation flow, then install `wheel_heat@0.1.36.mgu` from MGU Store or manually.

## Safe first activation

The app does not change the PANEL route automatically at boot. If the route is still stock, open Wheel Heat and press **Test** only while the vehicle is safely parked. This starts the service's temporary route trial; the app confirms the route only after its PANEL layer is accepted by `cluster-render`. The service rolls back an unconfirmed trial on timeout or socket loss.

The overlay is configured as cooperative, transparent, non-exclusive, and with `panel_take_over_stock = 0`. It must not be assumed to work on every MGU firmware without on-car validation. If the route or display is unavailable, the service should restore the stock route.

## Behaviour

- Reads `SteeringWheelClimate.heatingState`.
- Shows the steering-wheel icon only while heating is active.
- The **Test** button shows it for 3.5 seconds.
- The **Show/Hide** button controls the indicator.
- It does not control the steering-wheel heater.

## Source

- App: [apps/wheel_heat](apps/wheel_heat/)
- Bundled route service: [native/speedcam-cluster](native/speedcam-cluster/)
- Upstream service implementation: [skalitov-bit/bmwcaminfo](https://github.com/skalitov-bit/bmwcaminfo/tree/aurelm_speed_camera_warning%400.9.120/bmw-speed-camera-warning/native/speedcam-cluster)

The original SpeedCAM Cluster Service MIT notice is preserved in `native/speedcam-cluster/NOTICE.txt`.
