package com.frostlink.client;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Intent;
import android.net.ConnectivityManager;
import android.net.LinkProperties;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.VpnService;
import android.os.Build;
import android.os.ParcelFileDescriptor;
import org.json.JSONArray;
import org.json.JSONObject;
import go.Seq;
import libv2ray.CoreCallbackHandler;
import libv2ray.CoreController;
import libv2ray.Libv2ray;

public final class FrostVpnService extends VpnService {
    public static final String ACTION_START = "com.frostlink.client.START";
    public static final String ACTION_STOP = "com.frostlink.client.STOP";
    public static final String ACTION_STATE = "com.frostlink.client.STATE";
    public static final String EXTRA_CONFIG = "xray_config";
    private static final String CHANNEL_ID = "frostlink-vpn";
    private static volatile boolean running = false;
    public static boolean isRunning() { return running; }
    private volatile CoreController controller;
    private Thread worker;
    private static volatile boolean coreEnvInitialized = false;
    private volatile boolean stopping = false;
    private volatile Network physicalNetwork;

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_STOP.equals(intent.getAction())) {
            stopEngine();
            stopSelf();
            return START_NOT_STICKY;
        }
        if (intent == null || !ACTION_START.equals(intent.getAction())) return START_NOT_STICKY;
        startForeground(1, buildNotification("Подготовка защищённого соединения…"));
        final String config = intent.getStringExtra(EXTRA_CONFIG);
        if (config == null || config.length() < 16) { fail("Не получена конфигурация Xray."); return START_NOT_STICKY; }
        if (running) {
            updateNotification("VPN уже подключён");
            broadcast("connected", "VPN-туннель FrostLink уже активен.");
            return START_STICKY;
        }
        if (worker != null && worker.isAlive()) {
            updateNotification("Подключение уже запускается…");
            broadcast("starting", "Подключение уже запускается.");
            return START_STICKY;
        }
        stopping = false;
        worker = new Thread(() -> startEngine(config), "FrostLink-Xray-Start");
        worker.start();
        return START_STICKY;
    }

    private void startEngine(String configText) {
        int detachedFd = -1;
        try {
            String physical = getPhysicalInterface();
            if (physical == null || physical.trim().isEmpty()) throw new IllegalStateException("Не найдена активная сеть. Подключи Wi-Fi или Ethernet.");
            JSONObject config = new JSONObject(configText);
            JSONArray inbounds = config.getJSONArray("inbounds");
            boolean replaced = false;
            for (int i = 0; i < inbounds.length(); i++) {
                JSONObject inbound = inbounds.getJSONObject(i);
                if ("tun".equals(inbound.optString("protocol"))) {
                    JSONObject settings = inbound.getJSONObject("settings");
                    settings.put("autoOutboundsInterface", physical);
                    replaced = true;
                }
            }
            if (!replaced) throw new IllegalArgumentException("В конфигурации отсутствует TUN-вход.");

            Builder builder = new Builder().setSession("FrostLink").setMtu(1500)
                    .addAddress("10.203.0.1", 32).addRoute("0.0.0.0", 0)
                    .addDnsServer("1.1.1.1").addDnsServer("1.0.0.1");
            if (Build.VERSION.SDK_INT >= 21) {
                builder.addAddress("fd12:3456:789a::1", 128).addRoute("::", 0)
                        .addDnsServer("2606:4700:4700::1111");
            }
            if (physicalNetwork != null) builder.setUnderlyingNetworks(new Network[] { physicalNetwork });
            try { builder.addDisallowedApplication(getPackageName()); }
            catch (Exception e) { throw new IllegalStateException("Не удалось исключить FrostLink из собственного VPN-маршрута.", e); }
            ParcelFileDescriptor pfd = builder.establish();
            if (pfd == null) throw new IllegalStateException("Android не создал VPN-интерфейс.");
            detachedFd = pfd.detachFd();
            synchronized (FrostVpnService.class) {
                if (!coreEnvInitialized) {
                    Seq.setContext(getApplicationContext());
                    Libv2ray.initCoreEnv(getFilesDir().getAbsolutePath(), "");
                    coreEnvInitialized = true;
                }
            }
            if (stopping) throw new IllegalStateException("Запуск VPN отменён.");
            CoreController newController = Libv2ray.newCoreController(new CoreCallbackHandler() {
                @Override public long startup() { return 0L; }
                @Override public long shutdown() { return 0L; }
                @Override public long onEmitStatus(long status, String message) { return 0L; }
            });
            controller = newController;
            newController.startLoop(config.toString(), detachedFd);
            detachedFd = -1; // Xray owns the descriptor until StopLoop.
            if (stopping) {
                stopEngine();
                return;
            }
            running = true;
            broadcast("connected", "VPN-туннель FrostLink активен. Интерфейс: " + physical);
            updateNotification("VPN подключён");
        } catch (Exception e) {
            if (detachedFd >= 0) try { ParcelFileDescriptor.adoptFd(detachedFd).close(); } catch (Exception ignored) { }
            stopEngine();
            fail(e.getMessage() == null ? "Не удалось запустить Xray-core." : e.getMessage());
        }
    }

    private String getPhysicalInterface() {
        try {
            ConnectivityManager cm = (ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE);
            if (cm == null) return null;
            Network network = cm.getActiveNetwork();
            physicalNetwork = network;
            if (network != null) {
                NetworkCapabilities capabilities = cm.getNetworkCapabilities(network);
                if (capabilities != null && capabilities.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) {
                    throw new IllegalStateException("Сначала отключи другое VPN-приложение: FrostLink не может использовать активный VPN как физическую сеть.");
                }
                LinkProperties props = cm.getLinkProperties(network);
                if (props != null && props.getInterfaceName() != null) return props.getInterfaceName();
            }
        } catch (IllegalStateException e) {
            throw e;
        } catch (Exception e) {
            throw new IllegalStateException("Не удалось определить активный Wi-Fi/Ethernet/мобильный интерфейс.", e);
        }
        return null;
    }

    private void stopEngine() {
        stopping = true;
        running = false;
        CoreController c = controller; controller = null;
        if (c != null) try { c.stopLoop(); } catch (Exception ignored) { }
        broadcast("stopped", "VPN отключён.");
        stopForeground(true);
    }

    private void fail(String detail) {
        running = false;
        broadcast("error", detail == null ? "Ошибка запуска VPN." : detail);
        stopForeground(true);
        stopSelf();
    }

    private void broadcast(String state, String detail) {
        Intent i = new Intent(ACTION_STATE); i.setPackage(getPackageName()); i.putExtra("state", state); i.putExtra("detail", detail); sendBroadcast(i);
    }

    private Notification buildNotification(String text) {
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            nm.createNotificationChannel(new NotificationChannel(CHANNEL_ID, "FrostLink VPN", NotificationManager.IMPORTANCE_LOW));
        }
        Intent open = new Intent(this, MainActivity.class);
        int flags = Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0;
        PendingIntent pi = PendingIntent.getActivity(this, 0, open, flags);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, CHANNEL_ID) : new Notification.Builder(this);
        return b.setContentTitle("FrostLink").setContentText(text).setSmallIcon(android.R.drawable.stat_sys_download_done).setContentIntent(pi).setOngoing(true).build();
    }

    private void updateNotification(String text) {
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        nm.notify(1, buildNotification(text));
    }

    @Override public void onRevoke() { stopEngine(); stopSelf(); }
    @Override public void onDestroy() { stopEngine(); super.onDestroy(); }
}
