package com.cakrapala.observatory;

import android.content.Context;
import android.content.pm.ActivityInfo;
import android.hardware.GeomagneticField;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.view.WindowManager;

import androidx.core.view.ViewCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Native True-North Sky Orientation & Keep-Awake Capacitor Plugin for Android.
 *
 * Uses Android's fused `Sensor.TYPE_ROTATION_VECTOR` (which natively reports
 * device-to-ENU quaternion aligned to Magnetic North) combined with Android's
 * offline World Magnetic Model (`GeomagneticField`) to supply exact East-positive
 * magnetic declination for True-North alignment.
 */
@CapacitorPlugin(name = "SkyOrientation")
public class SkyOrientationPlugin extends Plugin implements SensorEventListener {

    private SensorManager sensorManager;
    private Sensor rotationSensor;
    private Sensor magneticSensor;
    private boolean isRunning = false;
    private float magneticDeclinationDeg = 0.0f;
    private float expectedMagneticFieldUt = 0.0f;
    private String headingSource = "magnetic-north";
    private final float[] quatWxyz = new float[4];
    private final float[] magFieldUt = new float[3];
    private float magFieldTotalUt = 0.0f;
    private int magneticAccuracy = 0;

    @Override
    public void load() {
        sensorManager = (SensorManager) getContext().getSystemService(Context.SENSOR_SERVICE);
        if (sensorManager != null) {
            rotationSensor = sensorManager.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR);
            magneticSensor = sensorManager.getDefaultSensor(Sensor.TYPE_MAGNETIC_FIELD);
        }
    }

    @PluginMethod
    public void isAvailable(PluginCall call) {
        JSObject ret = new JSObject();
        boolean hasRotationVector = rotationSensor != null;
        ret.put("available", hasRotationVector);
        ret.put("trueNorth", hasRotationVector);
        ret.put("magneticNorth", hasRotationVector);
        call.resolve(ret);
    }

    @PluginMethod
    public void start(PluginCall call) {
        if (sensorManager == null || rotationSensor == null) {
            call.reject("Android TYPE_ROTATION_VECTOR sensor is not available on this device.");
            return;
        }

        // Compute exact offline WMM magnetic declination if observer coordinates are provided
        Double lat = call.getDouble("latitude");
        Double lon = call.getDouble("longitude");
        Double elev = call.getDouble("elevationMeters");

        if (lat != null && lon != null) {
            float elevMeters = elev != null ? elev.floatValue() : 0.0f;
            GeomagneticField geoField = new GeomagneticField(
                lat.floatValue(),
                lon.floatValue(),
                elevMeters,
                System.currentTimeMillis()
            );
            magneticDeclinationDeg = geoField.getDeclination();
            // Android GeomagneticField returns total field strength in nanoTesla -> convert to µT
            expectedMagneticFieldUt = geoField.getFieldStrength() / 1000.0f;
            headingSource = "true-north";
        } else {
            magneticDeclinationDeg = 0.0f;
            expectedMagneticFieldUt = 0.0f;
            headingSource = "magnetic-north";
        }

        if (isRunning) {
            sensorManager.unregisterListener(this);
            isRunning = false;
        }

        // SENSOR_DELAY_GAME (~50 Hz) provides silky smooth 3D sky tracking without excessive battery draw
        boolean registered = sensorManager.registerListener(
            this,
            rotationSensor,
            SensorManager.SENSOR_DELAY_GAME
        );

        if (!registered) {
            call.reject("Failed to register TYPE_ROTATION_VECTOR listener.");
            return;
        }

        if (magneticSensor != null) {
            sensorManager.registerListener(this, magneticSensor, SensorManager.SENSOR_DELAY_UI);
        }

        isRunning = true;
        JSObject ret = new JSObject();
        ret.put("started", true);
        ret.put("headingSource", headingSource);
        ret.put("magneticDeclinationDeg", magneticDeclinationDeg);
        ret.put("expectedMagneticFieldUt", expectedMagneticFieldUt);
        call.resolve(ret);
    }

    @PluginMethod
    public void stop(PluginCall call) {
        stopSensorInternal();
        JSObject ret = new JSObject();
        ret.put("stopped", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void setKeepAwake(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        if (getActivity() != null) {
            getActivity().runOnUiThread(() -> {
                if (enabled) {
                    getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                } else {
                    getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                }
            });
        }
        JSObject ret = new JSObject();
        ret.put("enabled", enabled);
        call.resolve(ret);
    }

    /**
     * Switches the screen between portrait and landscape at runtime (Sky Map only).
     * The Activity declares `configChanges=orientation|screenSize`, so the WebView and
     * WebGL context survive the rotation without an Activity restart.
     */
    @PluginMethod
    public void setScreenOrientation(PluginCall call) {
        String raw = call.getString("mode", "landscape");
        final boolean portrait = "portrait".equalsIgnoreCase(raw);
        if (getActivity() == null) {
            call.reject("Activity unavailable.");
            return;
        }
        getActivity().runOnUiThread(() -> {
            getActivity().setRequestedOrientation(
                portrait
                    ? ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT
                    : ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
            );
            // Recompute display-cutout insets for the new orientation (--native-safe-*)
            ViewCompat.requestApplyInsets(getActivity().getWindow().getDecorView());
            JSObject ret = new JSObject();
            ret.put("mode", portrait ? "portrait" : "landscape");
            call.resolve(ret);
        });
    }

    @Override
    public void onSensorChanged(SensorEvent event) {
        if (!isRunning) {
            return;
        }

        int type = event.sensor.getType();
        if (type == Sensor.TYPE_MAGNETIC_FIELD) {
            magFieldUt[0] = event.values[0];
            magFieldUt[1] = event.values[1];
            magFieldUt[2] = event.values[2];
            magFieldTotalUt = (float) Math.sqrt(
                magFieldUt[0] * magFieldUt[0] +
                magFieldUt[1] * magFieldUt[1] +
                magFieldUt[2] * magFieldUt[2]
            );
            magneticAccuracy = event.accuracy;
            return;
        }

        if (type != Sensor.TYPE_ROTATION_VECTOR) {
            return;
        }

        // Android SensorManager.getQuaternionFromVector outputs [w, x, y, z] in Earth ENU frame
        SensorManager.getQuaternionFromVector(quatWxyz, event.values);

        JSObject data = new JSObject();
        data.put("w", quatWxyz[0]);
        data.put("x", quatWxyz[1]);
        data.put("y", quatWxyz[2]);
        data.put("z", quatWxyz[3]);
        data.put("headingSource", headingSource);
        data.put("magneticDeclinationDeg", magneticDeclinationDeg);
        data.put("expectedMagneticFieldUt", expectedMagneticFieldUt);
        data.put("magneticFieldUt", magFieldTotalUt);
        data.put("magX", magFieldUt[0]);
        data.put("magY", magFieldUt[1]);
        data.put("magZ", magFieldUt[2]);
        data.put("magneticAccuracy", magneticAccuracy);
        data.put("accuracy", event.accuracy);
        data.put("timestamp", event.timestamp);

        notifyListeners("orientation", data);
    }

    @Override
    public void onAccuracyChanged(Sensor sensor, int accuracy) {
        if (sensor != null && sensor.getType() == Sensor.TYPE_MAGNETIC_FIELD) {
            magneticAccuracy = accuracy;
        }
    }

    @Override
    protected void handleOnPause() {
        super.handleOnPause();
        if (isRunning && sensorManager != null) {
            sensorManager.unregisterListener(this);
        }
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        if (isRunning && sensorManager != null && rotationSensor != null) {
            sensorManager.registerListener(this, rotationSensor, SensorManager.SENSOR_DELAY_GAME);
            if (magneticSensor != null) {
                sensorManager.registerListener(this, magneticSensor, SensorManager.SENSOR_DELAY_UI);
            }
        }
    }

    @Override
    protected void handleOnDestroy() {
        stopSensorInternal();
        super.handleOnDestroy();
    }

    private void stopSensorInternal() {
        if (isRunning && sensorManager != null) {
            sensorManager.unregisterListener(this);
        }
        isRunning = false;
    }
}
