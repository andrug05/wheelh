# Wheel Heat

`index.html` is a visual preview. The native MGU source is in
`apps/wheel_heat/`.

## How the in-car app works

- It subscribes to BMW's `de.bmw.body.steeringwheelcomfort.SteeringWheelClimate.heatingState`
  SOME/IP signal. The state is read-only; the app does not switch the heater.
- When the signal reports heating on, the app sends one transparent steering-wheel/heat icon
  to the `panel` target of `cluster-render`. When heating is off, the layer is hidden.
- The layer is placed at `x=476, y=662` on the iDrive 7 1920×720 panel, below the speed-limit
  sign position in the reference photo.
- `cluster_render_client.js` is the renderer client from
  [eroobeeroo/idrive7-cluster-info](https://github.com/eroobeeroo/idrive7-cluster-info),
  originally by Robert Nisipeanu, under MPL-2.0. Its license is in
  [LICENSES/MPL-2.0.txt](../../LICENSES/MPL-2.0.txt).

The signal subscription follows the working pattern in
[cauliflowermossgrape/idrive7-apps](https://github.com/cauliflowermossgrape/idrive7-apps),
which already reads `heatingState` for its eDrive app. The cluster layer follows
[Cluster Info](https://github.com/eroobeeroo/idrive7-cluster-info); it needs
[cluster-render](https://github.com/robertnisipeanu/idrive-apps) installed from the MGU Store.

## Build and install

This repository currently contains the app source and browser preview, not the BMW MGU SDK or
the full app-kit build system. To build an installable package, copy `apps/wheel_heat/` into
`apps/wheel_heat/` in a compatible checkout of
[cauliflowermossgrape/idrive7-apps](https://github.com/cauliflowermossgrape/idrive7-apps),
then build it with that repository's MGU App Kit. Install the app and `cluster-render` through
the MGU Store on the car.

The overlay has not yet been validated on this specific vehicle. It is designed for iDrive 7;
the reported signal value and the 1920×720 panel coordinate should be checked on the car before
relying on it.
