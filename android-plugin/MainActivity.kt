package com.mirva.mada

import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Color
import android.os.Bundle
import androidx.activity.OnBackPressedCallback
import com.getcapacitor.BridgeActivity
import com.getcapacitor.BridgeWebChromeClient

class MainActivity : BridgeActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        registerPlugin(MadaMediaStorePlugin::class.java)
        super.onCreate(savedInstanceState)

        // Replace Android WebView's default gray play-triangle video poster with a 1x1 pure OLED black bitmap
        // and disable WebView's built-in ~400ms long-press haptic buzz so MADA emits strictly ONE 18ms pulse.
        bridge?.let { capBridge ->
            capBridge.webView?.let { wv ->
                wv.isHapticFeedbackEnabled = false
                wv.isLongClickable = false
                wv.setOnLongClickListener { true }
                wv.webChromeClient = object : BridgeWebChromeClient(capBridge) {
                    override fun getDefaultVideoPoster(): Bitmap {
                        return Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888).apply {
                            eraseColor(Color.BLACK)
                        }
                    }
                }
            }
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                bridge?.webView?.post {
                    bridge?.webView?.evaluateJavascript(
                        "window.dispatchEvent(new CustomEvent('mada:nativeBack'));",
                        null
                    )
                }
            }
        })

        // Capture cold-start Intent.ACTION_VIEW external Video/Audio launches
        MadaMediaStorePlugin.handleExternalViewIntent(this, intent, bridge?.webView)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        MadaMediaStorePlugin.handleExternalViewIntent(this, intent, bridge?.webView)
    }

    override fun onResume() {
        super.onResume()
        MadaAudioService.setActivityForeground(true)
    }

    override fun onPause() {
        MadaAudioService.setActivityForeground(false)
        super.onPause()
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        if (requestCode == MadaMediaStorePlugin.REQUEST_CODE_TRASH_DELETE) {
            MadaMediaStorePlugin.handleTrashDeleteActivityResult(resultCode)
            return
        }
        if (requestCode == MadaMediaStorePlugin.REQUEST_CODE_ALL_FILES_ACCESS) {
            MadaMediaStorePlugin.handleAllFilesAccessActivityResult()
            return
        }
        if (requestCode == MadaMediaStorePlugin.REQUEST_CODE_NATIVE_VIDEO_PLAYER) {
            MadaMediaStorePlugin.handleNativeVideoPlayerActivityResult(resultCode, data)
            return
        }
        super.onActivityResult(requestCode, resultCode, data)
    }
}
