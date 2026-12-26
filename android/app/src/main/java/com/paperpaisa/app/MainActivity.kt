package com.paperpaisa.app

import android.app.Activity
import android.content.ComponentName
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.provider.Settings
import android.text.TextUtils
import android.view.Gravity
import android.view.ViewGroup
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView

class MainActivity : Activity() {
    private lateinit var status: TextView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val page = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(24), dp(32), dp(24), dp(24))
            setBackgroundColor(0xFFFAF9F6.toInt())
        }

        page.addView(TextView(this).apply {
            text = "Paper Paisa"
            textSize = 28f
            setTextColor(0xFF1A1A1A.toInt())
        }, matchWrap())
        page.addView(TextView(this).apply {
            text = "Turn a digital payment into a moment of counting real notes."
            textSize = 16f
            setTextColor(0xFF5F5E5E.toInt())
            setPadding(0, dp(12), 0, dp(20))
        }, matchWrap())

        status = TextView(this).apply {
            textSize = 15f
            setTextColor(0xFF1A1A1A.toInt())
            setPadding(dp(16), dp(14), dp(16), dp(14))
            setBackgroundColor(0xFFFFFFFF.toInt())
        }
        page.addView(status, matchWrap())

        page.addView(actionButton("Enable display over other apps") {
            startActivity(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:$packageName")))
        })
        page.addView(actionButton("Enable payment screen detection") {
            startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
        })
        page.addView(actionButton("Try the cash counter") {
            startActivity(Intent(this, CountingActivity::class.java))
        })

        page.addView(TextView(this).apply {
            text = "Privacy: when detection is enabled, Paper Paisa reads visible UI text in the foreground app and sends a limited sample (up to 2,000 characters) to the Paper Paisa server for Sarvam Prism classification. The app does not save that text. Do not enable detection if you do not want screen text sent for this purpose."
            textSize = 13f
            setTextColor(0xFF5F5E5E.toInt())
            setPadding(0, dp(20), 0, 0)
        }, matchWrap())

        setContentView(page)
        refreshStatus()
    }

    override fun onResume() {
        super.onResume()
        if (::status.isInitialized) refreshStatus()
    }

    private fun refreshStatus() {
        val overlay = if (Settings.canDrawOverlays(this)) "Allowed" else "Not enabled"
        val detection = if (isDetectionEnabled()) "Enabled" else "Not enabled"
        status.text = "Overlay permission: $overlay\nPayment screen detection: $detection"
    }

    private fun isDetectionEnabled(): Boolean {
        val expected = ComponentName(this, PaymentScreenAccessibilityService::class.java)
        val enabled = Settings.Secure.getString(contentResolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES)
            ?: return false
        return TextUtils.SimpleStringSplitter(':').run {
            setString(enabled)
            var found = false
            while (hasNext()) {
                if (ComponentName.unflattenFromString(next()) == expected) found = true
            }
            found
        }
    }

    private fun actionButton(label: String, action: () -> Unit): Button = Button(this).apply {
        text = label
        isAllCaps = false
        setOnClickListener { action() }
        layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
            .apply { topMargin = dp(10) }
    }

    private fun matchWrap() = LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        ViewGroup.LayoutParams.WRAP_CONTENT,
    )

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()
}
