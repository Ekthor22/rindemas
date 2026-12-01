package cl.vectorsa.rindemas;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.content.IntentSender;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import androidx.core.content.FileProvider;
import androidx.webkit.WebSettingsCompat;
import androidx.webkit.WebViewAssetLoader;
import androidx.webkit.WebViewFeature;

import com.google.mlkit.vision.documentscanner.GmsDocumentScannerOptions;
import com.google.mlkit.vision.documentscanner.GmsDocumentScanning;
import com.google.mlkit.vision.documentscanner.GmsDocumentScanningResult;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.util.List;
import java.io.OutputStream;

/**
 * RindeMás · app nativa Android.
 * La app web (index.html, app.js, excel.js, plantilla.xlsx, data/) va empaquetada en assets/www y se sirve
 * con WebViewAssetLoader desde https://appassets.androidplatform.net (origen seguro: IndexedDB y
 * localStorage funcionan). Agrega lo que el navegador no da bien en el teléfono: cámara directa,
 * galería, guardar en Descargas, compartir archivos y el botón Atrás.
 */
public class MainActivity extends Activity {

    private static final String INICIO = "https://appassets.androidplatform.net/assets/www/index.html";
    private static final int REQ_ARCHIVO = 11;
    private static final int REQ_CAMARA = 12;
    private static final int REQ_ESCANER = 13;

    private WebView web;
    private ValueCallback<Uri[]> archivoCallback;
    private File fotoArchivo;
    private Uri fotoUri;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        web = new WebView(this);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setBackgroundColor(0xFF0B1433);
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true);
        s.setTextZoom(100);                 // la letra grande del sistema no desarma la pantalla
        s.setUseWideViewPort(true);         // respeta el ajuste "Tamaño de pantalla" de la app
        s.setLoadWithOverviewMode(true);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        if (WebViewFeature.isFeatureSupported(WebViewFeature.ALGORITHMIC_DARKENING)) {
            WebSettingsCompat.setAlgorithmicDarkeningAllowed(s, false); // sin modo oscuro forzado
        }

        final WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();

        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return loader.shouldInterceptRequest(request.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri u = request.getUrl();
                if ("appassets.androidplatform.net".equals(u.getHost())) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception e) { /* sin app para abrirlo */ }
                return true;
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (archivoCallback != null) archivoCallback.onReceiveValue(null);
                archivoCallback = callback;
                boolean imagen = false;
                String[] tipos = params.getAcceptTypes();
                if (tipos != null) for (String t : tipos) if (t != null && t.startsWith("image")) imagen = true;
                if (imagen && params.isCaptureEnabled()) return abrirEscaner();
                Intent i = new Intent(Intent.ACTION_GET_CONTENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType(imagen ? "image/*" : "*/*");
                if (params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                try {
                    startActivityForResult(Intent.createChooser(i, imagen ? "Elegir foto de la boleta" : "Elegir archivo"), REQ_ARCHIVO);
                } catch (ActivityNotFoundException e) {
                    archivoCallback = null;
                    return false;
                }
                return true;
            }
        });

        web.addJavascriptInterface(new Puente(), "AndroidBridge");
        if (savedInstanceState != null) web.restoreState(savedInstanceState);
        else web.loadUrl(INICIO);
    }

    /**
     * Escáner de documentos de Google (como CamScanner): detecta los bordes, endereza, quita sombras y
     * permite filtros y varias páginas. Si no está disponible (sin Google Play services), usa la cámara normal.
     */
    private boolean abrirEscaner() {
        try {
            GmsDocumentScannerOptions op = new GmsDocumentScannerOptions.Builder()
                    .setGalleryImportAllowed(true)
                    .setPageLimit(4)
                    .setResultFormats(GmsDocumentScannerOptions.RESULT_FORMAT_JPEG)
                    .setScannerMode(GmsDocumentScannerOptions.SCANNER_MODE_FULL)
                    .build();
            GmsDocumentScanning.getClient(op).getStartScanIntent(this)
                    .addOnSuccessListener(is -> {
                        try {
                            startIntentSenderForResult(is, REQ_ESCANER, null, 0, 0, 0);
                        } catch (IntentSender.SendIntentException e) {
                            abrirCamara();
                        }
                    })
                    .addOnFailureListener(e -> {
                        aviso("Escáner no disponible: se abre la cámara");
                        abrirCamara();
                    });
            return true;
        } catch (Throwable t) {
            return abrirCamara();
        }
    }

    /** Copia las páginas escaneadas a la caché como rmscan_*.jpg (la página sabe que ya vienen recortadas). */
    private Uri[] paginasEscaneadas(Intent data) {
        GmsDocumentScanningResult r = GmsDocumentScanningResult.fromActivityResultIntent(data);
        if (r == null || r.getPages() == null || r.getPages().isEmpty()) return null;
        List<GmsDocumentScanningResult.Page> pags = r.getPages();
        File dir = new File(getCacheDir(), "fotos");
        if (!dir.exists() && !dir.mkdirs()) return null;
        Uri[] out = new Uri[pags.size()];
        long t = System.currentTimeMillis();
        for (int i = 0; i < pags.size(); i++) {
            File f = new File(dir, "rmscan_" + t + "_" + (i + 1) + ".jpg");
            try (InputStream in = getContentResolver().openInputStream(pags.get(i).getImageUri());
                 FileOutputStream fo = new FileOutputStream(f)) {
                if (in == null) return null;
                byte[] buf = new byte[65536];
                int n;
                while ((n = in.read(buf)) > 0) fo.write(buf, 0, n);
            } catch (Exception e) {
                return null;
            }
            out[i] = FileProvider.getUriForFile(this, getPackageName() + ".files", f);
        }
        return out;
    }

    /** Cámara del teléfono: la foto queda en la caché de la app y se entrega a la página. */
    private boolean abrirCamara() {
        try {
            File dir = new File(getCacheDir(), "fotos");
            if (!dir.exists() && !dir.mkdirs()) throw new Exception("sin espacio");
            fotoArchivo = new File(dir, "boleta_" + System.currentTimeMillis() + ".jpg");
            fotoUri = FileProvider.getUriForFile(this, getPackageName() + ".files", fotoArchivo);
            Intent c = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
            c.putExtra(MediaStore.EXTRA_OUTPUT, fotoUri);
            c.setClipData(ClipData.newRawUri("foto", fotoUri));
            c.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            startActivityForResult(c, REQ_CAMARA);
            return true;
        } catch (Exception e) {
            aviso("No pude abrir la cámara: " + e.getMessage());
            if (archivoCallback != null) { archivoCallback.onReceiveValue(null); archivoCallback = null; }
            return false;
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (archivoCallback == null) return;
        Uri[] res = null;
        if (requestCode == REQ_ESCANER) {
            if (resultCode == RESULT_OK && data != null) res = paginasEscaneadas(data);
        } else if (requestCode == REQ_CAMARA) {
            if (resultCode == RESULT_OK && fotoArchivo != null && fotoArchivo.length() > 0) res = new Uri[]{fotoUri};
        } else if (requestCode == REQ_ARCHIVO && resultCode == RESULT_OK && data != null) {
            ClipData clip = data.getClipData();
            if (clip != null && clip.getItemCount() > 0) {
                res = new Uri[clip.getItemCount()];
                for (int k = 0; k < clip.getItemCount(); k++) res[k] = clip.getItemAt(k).getUri();
            } else if (data.getData() != null) {
                res = new Uri[]{data.getData()};
            }
        }
        archivoCallback.onReceiveValue(res);
        archivoCallback = null;
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (web != null) web.saveState(outState);
    }

    @Override
    public void onBackPressed() {
        // Atrás: cierra el detalle o vuelve a Inicio; recién desde Inicio sale de la app
        web.evaluateJavascript("(window._rmBack&&window._rmBack())?'1':'0'", new ValueCallback<String>() {
            @Override
            public void onReceiveValue(String v) {
                if (v == null || !v.contains("1")) MainActivity.super.onBackPressed();
            }
        });
    }

    @Override
    protected void onDestroy() {
        if (web != null) { web.destroy(); web = null; }
        super.onDestroy();
    }

    private void aviso(final String m) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() { Toast.makeText(MainActivity.this, m, Toast.LENGTH_LONG).show(); }
        });
    }

    private static String limpio(String nombre) {
        String n = nombre == null ? "archivo" : nombre.replaceAll("[^A-Za-z0-9._-]+", "_");
        return n.isEmpty() ? "archivo" : n;
    }

    /** Funciones nativas disponibles para la app web como window.AndroidBridge */
    private class Puente {

        /** Abre el menú Compartir de Android (WhatsApp, Gmail, Drive, Mis archivos…). */
        @JavascriptInterface
        public void shareFile(String b64, String nombre, String mime) {
            try {
                byte[] b = Base64.decode(b64, Base64.DEFAULT);
                File dir = new File(getCacheDir(), "salida");
                if (!dir.exists() && !dir.mkdirs()) throw new Exception("sin espacio");
                File f = new File(dir, limpio(nombre));
                FileOutputStream fo = new FileOutputStream(f);
                fo.write(b);
                fo.close();
                Uri u = FileProvider.getUriForFile(MainActivity.this, getPackageName() + ".files", f);
                Intent s = new Intent(Intent.ACTION_SEND);
                s.setType(mime == null || mime.isEmpty() ? "application/octet-stream" : mime);
                s.putExtra(Intent.EXTRA_STREAM, u);
                s.putExtra(Intent.EXTRA_SUBJECT, f.getName());
                s.setClipData(ClipData.newRawUri(f.getName(), u));
                s.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                Intent ch = Intent.createChooser(s, "Compartir " + f.getName());
                ch.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                startActivity(ch);
            } catch (Exception e) {
                aviso("No pude compartir el archivo: " + e.getMessage());
            }
        }

        /** Guarda el archivo en la carpeta Descargas del teléfono. Devuelve "" si salió bien, o el error. */
        @JavascriptInterface
        public String saveFile(String b64, String nombre, String mime) {
            try {
                byte[] b = Base64.decode(b64, Base64.DEFAULT);
                String n = limpio(nombre);
                String tipo = mime == null || mime.isEmpty() ? "application/octet-stream" : mime;
                if (Build.VERSION.SDK_INT >= 29) {
                    ContentResolver cr = getContentResolver();
                    ContentValues v = new ContentValues();
                    v.put(MediaStore.MediaColumns.DISPLAY_NAME, n);
                    v.put(MediaStore.MediaColumns.MIME_TYPE, tipo);
                    v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/RindeMas");
                    Uri u = cr.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                    if (u == null) throw new Exception("no se pudo crear el archivo");
                    OutputStream o = cr.openOutputStream(u);
                    if (o == null) throw new Exception("no se pudo escribir");
                    o.write(b);
                    o.close();
                    aviso("Guardado en Descargas/RindeMas: " + n);
                    return "";
                }
                return "Android antiguo: usa Compartir";
            } catch (Exception e) {
                return e.getMessage() == null ? "error" : e.getMessage();
            }
        }

        @JavascriptInterface
        public String version() {
            return BuildConfig.VERSION_NAME + " (" + BuildConfig.VERSION_CODE + ")";
        }

        @JavascriptInterface
        public String plataforma() {
            return "Android " + Build.VERSION.RELEASE;
        }
    }
}
