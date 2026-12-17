package pw.nodeshift.messenger;

import android.app.Activity;
import android.content.pm.PackageManager;
import android.os.Build;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import com.google.android.gms.nearby.Nearby;
import com.google.android.gms.nearby.connection.*;
import org.json.JSONObject;
import java.util.*;

public final class NearbyLink {
    static final int REQUEST = 674;
    private static final String SERVICE = "pw.nodeshift.messenger";
    private static final int LIMIT = 6;
    private final Activity app;
    private final WebView web;
    private ConnectionsClient client;
    private String name;
    private int generation;
    private final Set<String> pending=new HashSet<>(), connected=new HashSet<>();
    private final Set<String> requested=new HashSet<>();
    NearbyLink(Activity app,WebView web){this.app=app;this.web=web;}

    private void emit(String event,String id,String value){
        web.evaluateJavascript("window.onMesh?.("+JSONObject.quote(event)+","+JSONObject.quote(id)+","+JSONObject.quote(value)+")",null);
    }
    private void fail(int gen){
        if(gen!=generation)return;
        stop();emit("error","","");
    }
    private String[] required(){
        List<String> permissions=new ArrayList<>();
        if(Build.VERSION.SDK_INT>=31)Collections.addAll(permissions,"android.permission.BLUETOOTH_SCAN","android.permission.BLUETOOTH_ADVERTISE","android.permission.BLUETOOTH_CONNECT");
        if(Build.VERSION.SDK_INT>=33)permissions.add("android.permission.NEARBY_WIFI_DEVICES");
        else Collections.addAll(permissions,"android.permission.ACCESS_COARSE_LOCATION","android.permission.ACCESS_FINE_LOCATION");
        return permissions.toArray(new String[0]);
    }
    @JavascriptInterface public void command(String cmd,String id,String value){
        app.runOnUiThread(()->{
            try{
                if("stop".equals(cmd)){stop();return;}
                if("start".equals(cmd)&&value.matches("ns5[0-9a-f]{16}")){
                    stop();name=value;
                    String[] list=required();
                    for(String p:list)if(app.checkSelfPermission(p)!=PackageManager.PERMISSION_GRANTED){
                        app.requestPermissions(list,REQUEST);return;
                    }
                    permissions();return;
                }
                if(client==null)return;
                if("accept".equals(cmd)&&pending.remove(id)){
                    int gen=generation;
                    client.acceptConnection(id,receiver(gen)).addOnFailureListener(e->{if(gen==generation)lost(id);});
                }else if("reject".equals(cmd)&&pending.remove(id)){
                    client.rejectConnection(id);lost(id);
                }else if("send".equals(cmd)&&connected.contains(id)&&value.length()<=11000){
                    client.sendPayload(id,Payload.fromBytes(Base64.decode(value,Base64.NO_WRAP)));
                }
            }catch(RuntimeException e){fail(generation);}
        });
    }
    private void lost(String id){
        requested.remove(id);pending.remove(id);connected.remove(id);emit("lost",id,"");
    }
    private PayloadCallback receiver(int gen){
        return new PayloadCallback(){
            @Override public void onPayloadReceived(String id,Payload payload){
                byte[] data=payload.asBytes();
                if(generation==gen&&connected.contains(id)&&data!=null&&data.length<=8192)
                    emit("data",id,Base64.encodeToString(data,Base64.NO_WRAP));
            }
            @Override public void onPayloadTransferUpdate(String id,PayloadTransferUpdate update){}
        };
    }
    void permissions(){
        if(name==null||client!=null)return;
        final int gen=generation;
        for(String p:required())if(app.checkSelfPermission(p)!=PackageManager.PERMISSION_GRANTED){fail(gen);return;}
        try{
            client=Nearby.getConnectionsClient(app);
            ConnectionLifecycleCallback lifecycle=new ConnectionLifecycleCallback(){
                @Override public void onConnectionInitiated(String id,ConnectionInfo info){
                    if(generation!=gen)return;
                    String remote=info.getEndpointName();
                    if(remote==null||!remote.matches("ns5[0-9a-f]{16}")||connected.size()+pending.size()>=LIMIT){
                        client.rejectConnection(id);return;
                    }
                    pending.add(id);emit("verify",id,info.getAuthenticationDigits());
                }
                @Override public void onConnectionResult(String id,ConnectionResolution outcome){
                    if(generation!=gen)return;
                    requested.remove(id);pending.remove(id);
                    if(outcome.getStatus().isSuccess()){connected.add(id);emit("connected",id,"");}
                    else lost(id);
                }
                @Override public void onDisconnected(String id){if(generation==gen)lost(id);}
            };
            EndpointDiscoveryCallback discovery=new EndpointDiscoveryCallback(){
                @Override public void onEndpointFound(String id,DiscoveredEndpointInfo info){
                    if(generation!=gen||connected.contains(id)||pending.contains(id)||connected.size()+requested.size()>=LIMIT)return;
                    String other=info.getEndpointName();
                    if(other!=null&&other.matches("ns5[0-9a-f]{16}")&&name.compareTo(other)<0&&requested.add(id))
                        client.requestConnection(name,id,lifecycle).addOnFailureListener(e->{if(gen==generation)lost(id);});
                }
                @Override public void onEndpointLost(String id){if(gen==generation&&!pending.contains(id))requested.remove(id);}
            };
            client.startAdvertising(name,SERVICE,lifecycle,new AdvertisingOptions.Builder().setStrategy(Strategy.P2P_CLUSTER).build())
                .addOnFailureListener(e->fail(gen));
            client.startDiscovery(SERVICE,discovery,new DiscoveryOptions.Builder().setStrategy(Strategy.P2P_CLUSTER).build())
                .addOnFailureListener(e->fail(gen));
        }catch(RuntimeException e){fail(gen);}
    }
    void stop(){
        generation++;name=null;connected.clear();pending.clear();requested.clear();
        if(client!=null){
            try{client.stopAdvertising();client.stopDiscovery();client.stopAllEndpoints();}catch(RuntimeException ignored){}
            client=null;
        }
    }
}
