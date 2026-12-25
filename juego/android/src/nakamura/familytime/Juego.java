package nakamura.familytime;

import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ActivityInfo;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Bundle;
import android.view.DisplayCutout;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;
import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import org.json.JSONException;
import org.json.JSONObject;

/** El mismo juego de la página, a pantalla completa y sin conexión. Todo lo del juego está en assets/index.html; aquí solo va lo que un navegador no puede hacer. */
public class Juego extends Activity {
    private static final String INICIO = "https://juego.local/index.html"; // dirección inventada: se responde con el archivo de la app
    private WebView web;
    private FrameLayout marco;
    private long ultimoAtras;
    private volatile String bordes = "[0,0,0,0]";

    @Override
    protected void onCreate(Bundle estado) {
        super.onCreate(estado);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        marco = new FrameLayout(this);
        marco.setBackgroundColor(getColor(R.color.fondo));
        marco.setOnApplyWindowInsetsListener((v, i) -> { // el bosque llena la pantalla; el juego aparta sus botones de la cámara frontal
            DisplayCutout c = i.getDisplayCutout();
            float d = getResources().getDisplayMetrics().density;
            bordes = c == null ? "[0,0,0,0]" : "[" + Math.round(c.getSafeInsetLeft() / d) + "," + Math.round(c.getSafeInsetTop() / d) + "," + Math.round(c.getSafeInsetRight() / d) + "," + Math.round(c.getSafeInsetBottom() / d) + "]";
            web.evaluateJavascript("window.FTN && FTN.layout()", null);
            return i;
        });
        setContentView(marco);
        abrir();
    }

    private void abrir() {
        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.fondo));
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setVerticalScrollBarEnabled(false);
        web.setHorizontalScrollBarEnabled(false);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setTextZoom(100); // el tamaño de letra del teléfono no desacomoda los botones
        s.setSupportZoom(false);
        web.addJavascriptInterface(new Telefono(), "Telefono");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                try {
                    if (INICIO.equals(r.getUrl().toString())) return new WebResourceResponse("text/html", "utf-8", getAssets().open("index.html"));
                } catch (IOException e) { /* responde vacío */ }
                return new WebResourceResponse("text/plain", "utf-8", 404, "No existe", null, new ByteArrayInputStream(new byte[0]));
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                return !INICIO.equals(r.getUrl().toString());
            }

            @Override
            public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { // el sistema cerró el dibujo por falta de memoria: se abre otra vez desde lo guardado
                marco.removeView(v);
                v.destroy();
                abrir();
                return true;
            }
        });
        marco.addView(web, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        web.loadUrl(INICIO);
    }

    @SuppressWarnings("deprecation")
    private void pantallaCompleta() {
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
            | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
    }

    @Override
    public void onWindowFocusChanged(boolean conFoco) {
        super.onWindowFocusChanged(conFoco);
        if (conFoco) pantallaCompleta();
    }

    @Override
    protected void onPause() { // el juego guarda y se detiene por completo: no gasta batería en segundo plano
        web.onPause();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
    }

    @Override
    protected void onDestroy() {
        marco.removeAllViews();
        web.destroy();
        super.onDestroy();
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() { // primero cierra lo que esté abierto en el juego; para salir, dos veces
        web.evaluateJavascript("!!(window.FTN && FTN.back())", cerro -> {
            if ("true".equals(cerro)) return;
            long ahora = System.currentTimeMillis();
            if (ahora - ultimoAtras < 2500) { moveTaskToBack(true); return; }
            ultimoAtras = ahora;
            Toast.makeText(this, "Toca otra vez para salir", Toast.LENGTH_SHORT).show();
        });
    }

    /** Lo que el juego puede pedirle al teléfono. Ver src/phone.js. */
    public class Telefono {
        private File archivo(String clave) {
            return new File(getFilesDir(), clave.replaceAll("[^a-z0-9_]", "") + ".json");
        }

        @JavascriptInterface
        public synchronized String leer(String clave) {
            try {
                File f = archivo(clave);
                return f.exists() ? new String(Files.readAllBytes(f.toPath()), StandardCharsets.UTF_8) : null;
            } catch (IOException e) {
                return null;
            }
        }

        @JavascriptInterface
        public synchronized boolean guardar(String clave, String texto) { // escribe aparte y luego cambia el nombre: si se apaga a medias, queda la anterior
            File f = archivo(clave), nuevo = new File(f.getPath() + ".nuevo");
            if (texto.isEmpty()) return !f.exists() || f.delete();
            try (FileOutputStream o = new FileOutputStream(nuevo)) {
                o.write(texto.getBytes(StandardCharsets.UTF_8));
                o.getFD().sync();
            } catch (IOException e) {
                return false;
            }
            return nuevo.renameTo(f);
        }

        @JavascriptInterface
        public void copiar(String texto) {
            runOnUiThread(() -> getSystemService(ClipboardManager.class).setPrimaryClip(ClipData.newPlainText("Family Time", texto)));
        }

        @JavascriptInterface
        public String pegar() {
            ClipData c = getSystemService(ClipboardManager.class).getPrimaryClip();
            CharSequence t = c == null || c.getItemCount() == 0 ? null : c.getItemAt(0).coerceToText(Juego.this);
            return t == null ? "" : t.toString();
        }

        @JavascriptInterface
        public String bordes() { // lo que tapa la cámara: izquierda, arriba, derecha y abajo
            return bordes;
        }

        @JavascriptInterface
        public void girar(boolean vertical) {
            runOnUiThread(() -> setRequestedOrientation(vertical ? ActivityInfo.SCREEN_ORIENTATION_PORTRAIT : ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE));
        }

        @JavascriptInterface
        public String estado() { // temperatura de la batería en °C, carga, modelo y versión de Android
            Intent b = registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
            if (b == null) return "null";
            try {
                return new JSONObject().put("temp", b.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, 0) / 10.0)
                    .put("nivel", Math.round(100f * b.getIntExtra(BatteryManager.EXTRA_LEVEL, 0) / Math.max(1, b.getIntExtra(BatteryManager.EXTRA_SCALE, 100))))
                    .put("modelo", Build.MANUFACTURER + " " + Build.MODEL).put("android", Build.VERSION.RELEASE).toString();
            } catch (JSONException e) {
                return "null";
            }
        }
    }
}
