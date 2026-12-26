package com.paperpaisa.app

import android.accessibilityservice.AccessibilityService
import android.content.Intent
import android.graphics.PixelFormat
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.provider.Settings
import android.view.Gravity
import android.view.WindowManager
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import android.widget.LinearLayout
import android.widget.TextView
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.nio.charset.StandardCharsets
import java.util.concurrent.Executors

class PaymentScreenAccessibilityService : AccessibilityService() {
    private val mainHandler = Handler(Looper.getMainLooper())
    private val classifierExecutor = Executors.newSingleThreadExecutor()
    private lateinit var windowManager: WindowManager
    private var overlayView: LinearLayout? = null
    private var activeScreenKey = ""
    private var lastRequestedKey = ""
    private var lastClassificationStartedAt = 0L
    private var dismissedScreenKey = ""
    private var pendingEvaluation: Runnable? = null

    override fun onServiceConnected() {
        super.onServiceConnected()
        windowManager = getSystemService(WINDOW_SERVICE) as WindowManager
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        if (event == null || !::windowManager.isInitialized || !Settings.canDrawOverlays(this)) return
        val packageName = event.packageName?.toString().orEmpty()
        if (packageName.isBlank() || packageName == this.packageName) return

        val root = rootInActiveWindow ?: return
        val screenText = sanitizeForClassification(collectVisibleText(root).trim()).take(MAX_SCREEN_TEXT)
        if (screenText.isBlank()) return

        val key = screenKey(packageName, screenText)
        if (key != activeScreenKey) {
            activeScreenKey = key
            lastRequestedKey = ""
            dismissedScreenKey = ""
            hideOverlay()
        }
        if (key == dismissedScreenKey || key == lastRequestedKey) return

        pendingEvaluation?.let(mainHandler::removeCallbacks)
        val evaluate = Runnable {
            if (activeScreenKey != key || key == dismissedScreenKey || key == lastRequestedKey) return@Runnable
            lastRequestedKey = key
            lastClassificationStartedAt = SystemClock.elapsedRealtime()
            classifierExecutor.execute {
                val isPaymentScreen = try {
                    classifyWithSarvam(packageName, screenText)
                } catch (_: Exception) {
                    isLikelyPaymentText(screenText)
                }
                mainHandler.post {
                    if (isPaymentScreen && activeScreenKey == key && dismissedScreenKey != key) {
                        showOverlay(key)
                    }
                }
            }
        }
        pendingEvaluation = evaluate
        val sinceLastRequest = SystemClock.elapsedRealtime() - lastClassificationStartedAt
        val throttleDelay = (MIN_CLASSIFICATION_INTERVAL_MS - sinceLastRequest).coerceAtLeast(0L)
        mainHandler.postDelayed(evaluate, maxOf(DEBOUNCE_MS, throttleDelay))
    }

    override fun onInterrupt() = Unit

    override fun onDestroy() {
        pendingEvaluation?.let(mainHandler::removeCallbacks)
        hideOverlay()
        classifierExecutor.shutdownNow()
        super.onDestroy()
    }

    private fun classifyWithSarvam(packageName: String, screenText: String): Boolean {
        val endpoint = BuildConfig.API_BASE_URL.trimEnd('/') + "/api/payment-screen"
        val connection = (URL(endpoint).openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            connectTimeout = 8000
            readTimeout = 8000
            doOutput = true
            setRequestProperty("Content-Type", "application/json; charset=utf-8")
        }
        try {
            val payload = JSONObject()
                .put("packageName", packageName)
                .put("screenText", screenText)
                .toString()
            connection.outputStream.use { stream ->
                stream.write(payload.toByteArray(StandardCharsets.UTF_8))
            }

            if (connection.responseCode !in 200..299) throw IllegalStateException("Classifier returned ${connection.responseCode}")
            val response = connection.inputStream.bufferedReader().use { it.readText() }
            return JSONObject(response).optBoolean("isPaymentPage", false)
        } finally {
            connection.disconnect()
        }
    }

    private fun collectVisibleText(root: AccessibilityNodeInfo): String {
        val result = StringBuilder()
        val stack = ArrayDeque<Pair<AccessibilityNodeInfo, Int>>()
        stack.add(root to 0)
        var visited = 0
        while (stack.isNotEmpty() && visited < MAX_NODES && result.length < MAX_SCREEN_TEXT) {
            val (node, depth) = stack.removeLast()
            visited++
            if (!node.isPassword) {
                node.text?.toString()?.takeIf { it.isNotBlank() }?.let {
                    result.append(it).append('\n')
                }
                node.contentDescription?.toString()?.takeIf { it.isNotBlank() }?.let {
                    result.append(it).append('\n')
                }
            }
            if (depth < MAX_DEPTH) {
                for (index in 0 until node.childCount) {
                    node.getChild(index)?.let { stack.add(it to depth + 1) }
                }
            }
        }
        return result.toString().replace(Regex("[\\t ]+"), " ").trim()
    }

    private fun screenKey(packageName: String, text: String): String {
        val normalized = text.lowercase().replace(Regex("\\s+"), " ").take(1200)
        return "$packageName:${normalized.hashCode()}"
    }

    private fun sanitizeForClassification(text: String): String {
        return text
            .replace(Regex("(?i)\\b(?:otp|one[- ]time password|verification code)\\b[^\\n]{0,32}\\b\\d{4,8}\\b"), "[verification code redacted]")
            .replace(Regex("(?i)\\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\\.[A-Z]{2,}\\b"), "[email redacted]")
            .replace(Regex("(?<!\\d)(?:\\+?91[ -]?)?[6-9]\\d{9}(?!\\d)"), "[phone redacted]")
            .replace(Regex("(?<!\\d)(?:\\d[ -]?){13,19}(?!\\d)"), "[card number redacted]")
    }

    private fun isLikelyPaymentText(text: String): Boolean {
        val normalized = text.lowercase()
        val directCues = listOf(
            "pay now", "proceed to pay", "make payment", "place order", "place your order",
            "select payment method", "choose payment method", "payment options", "upi payment",
            "pay using", "complete payment", "confirm and pay", "checkout",
        )
        if (directCues.any(normalized::contains)) return true
        val paymentCue = listOf("payment method", "upi", "net banking", "credit card", "debit card").any(normalized::contains)
        val actionCue = listOf("continue", "confirm", "pay", "proceed", "order").any(normalized::contains)
        return paymentCue && actionCue
    }

    private fun showOverlay(screenKey: String) {
        if (overlayView != null || !Settings.canDrawOverlays(this)) return
        val density = resources.displayMetrics.density
        val bubble = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding((18 * density).toInt(), (10 * density).toInt(), (8 * density).toInt(), (10 * density).toInt())
            background = GradientDrawable().apply {
                shape = GradientDrawable.RECTANGLE
                cornerRadius = 28 * density
                setColor(0xFFFFEDE8.toInt())
                setStroke((1.5f * density).toInt(), 0xFFD95D39.toInt())
            }
            elevation = 12 * density
            contentDescription = "Count this as money. Tap to open the cash counter."
        }
        val title = TextView(this).apply {
            text = "Count this as money"
            textSize = 15f
            setTextColor(0xFF862201.toInt())
            setTypeface(typeface, Typeface.BOLD)
            isClickable = true
            isFocusable = true
            setPadding(0, (4 * density).toInt(), (12 * density).toInt(), (4 * density).toInt())
            setOnClickListener {
                dismissedScreenKey = screenKey
                hideOverlay()
                startActivity(Intent(this@PaymentScreenAccessibilityService, CountingActivity::class.java).apply {
                    putExtra(CountingActivity.EXTRA_AMOUNT, DEFAULT_AMOUNT)
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                })
            }
        }
        val dismiss = TextView(this).apply {
            text = "×"
            textSize = 22f
            gravity = Gravity.CENTER
            setTextColor(0xFF862201.toInt())
            contentDescription = "Dismiss payment prompt"
            setPadding((8 * density).toInt(), 0, (8 * density).toInt(), 0)
            setOnClickListener {
                dismissedScreenKey = screenKey
                hideOverlay()
            }
        }
        bubble.addView(title, LinearLayout.LayoutParams(0, -2, 1f))
        bubble.addView(dismiss, LinearLayout.LayoutParams(-2, -2))

        val params = WindowManager.LayoutParams(
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
            PixelFormat.TRANSLUCENT,
        ).apply {
            gravity = Gravity.TOP or Gravity.CENTER_HORIZONTAL
            y = (88 * density).toInt()
        }
        try {
            windowManager.addView(bubble, params)
            overlayView = bubble
        } catch (_: RuntimeException) {
            overlayView = null
        }
    }

    private fun hideOverlay() {
        val current = overlayView ?: return
        try {
            windowManager.removeView(current)
        } catch (_: RuntimeException) {
            // The window may already have been removed by Android when access is revoked.
        }
        overlayView = null
    }

    companion object {
        private const val MAX_SCREEN_TEXT = 2000
        private const val MAX_NODES = 100
        private const val MAX_DEPTH = 12
        private const val DEFAULT_AMOUNT = 1200
        private const val DEBOUNCE_MS = 650L
        private const val MIN_CLASSIFICATION_INTERVAL_MS = 2500L
    }
}
