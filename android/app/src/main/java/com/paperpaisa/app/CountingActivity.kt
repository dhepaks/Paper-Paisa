package com.paperpaisa.app

import android.app.Activity
import android.graphics.Color
import android.os.Bundle
import android.view.View
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.TextView
import android.widget.Toast
import java.net.URLEncoder

class CountingActivity : Activity() {
    private lateinit var webView: WebView
    private lateinit var errorView: TextView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val root = FrameLayout(this)
        webView = WebView(this).apply {
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            webViewClient = object : WebViewClient() {
                override fun onPageStarted(view: WebView, url: String, favicon: android.graphics.Bitmap?) {
                    errorView.visibility = View.GONE
                }

                override fun onReceivedError(
                    view: WebView,
                    request: WebResourceRequest,
                    error: WebResourceError,
                ) {
                    if (request.isForMainFrame) showLoadError()
                }

                override fun onReceivedHttpError(
                    view: WebView,
                    request: WebResourceRequest,
                    errorResponse: android.webkit.WebResourceResponse,
                ) {
                    if (request.isForMainFrame && errorResponse.statusCode >= 400) showLoadError()
                }
            }
        }
        root.addView(webView, FrameLayout.LayoutParams(-1, -1))
        errorView = TextView(this).apply {
            text = "Paper Paisa could not load. Tap to try again."
            textSize = 16f
            gravity = android.view.Gravity.CENTER
            setTextColor(Color.WHITE)
            setBackgroundColor(0xFF1A1A1A.toInt())
            setPadding(32, 24, 32, 24)
            visibility = View.GONE
            setOnClickListener { loadCounter() }
            contentDescription = "Retry loading the cash counter"
        }
        root.addView(errorView, FrameLayout.LayoutParams(-1, -1))
        setContentView(root)
        loadCounter()
    }

    private fun loadCounter() {
        val amount = intent.getIntExtra(EXTRA_AMOUNT, DEFAULT_AMOUNT).coerceAtLeast(10)
        val encoded = URLEncoder.encode(amount.toString(), "UTF-8")
        val baseUrl = BuildConfig.API_BASE_URL.trimEnd('/')
        errorView.visibility = View.GONE
        webView.loadUrl("$baseUrl/?amount=$encoded")
    }

    private fun showLoadError() {
        errorView.visibility = View.VISIBLE
        Toast.makeText(this, "Check your connection and tap to retry.", Toast.LENGTH_SHORT).show()
    }

    override fun onBackPressed() {
        if (webView.canGoBack()) webView.goBack() else super.onBackPressed()
    }

    override fun onDestroy() {
        webView.destroy()
        super.onDestroy()
    }

    companion object {
        const val EXTRA_AMOUNT = "com.paperpaisa.app.extra.AMOUNT"
        private const val DEFAULT_AMOUNT = 1200
    }
}
