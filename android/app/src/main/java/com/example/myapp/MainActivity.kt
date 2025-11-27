package com.example.myapp

import android.os.Bundle
import android.webkit.WebChromeClient
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.appcompat.app.AppCompatActivity

class MainActivity : AppCompatActivity() {
  private lateinit var web: WebView

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    setContentView(R.layout.activity_main)
    web = findViewById(R.id.webview)

    WebView.setWebContentsDebuggingEnabled(true) // debug için

    val settings: WebSettings = web.settings
    settings.javaScriptEnabled = true
    settings.domStorageEnabled = true
    settings.loadWithOverviewMode = true
    settings.useWideViewPort = true
    settings.allowFileAccess = true
    settings.allowContentAccess = true
    settings.allowFileAccessFromFileURLs = true
    settings.allowUniversalAccessFromFileURLs = true

    web.webViewClient = WebViewClient()
    web.webChromeClient = WebChromeClient()

    // local asset içinden index.html yükle
    web.loadUrl("file:///android_asset/www/index.html")
  }

  override fun onBackPressed() {
    if (web.canGoBack()) web.goBack() else super.onBackPressed()
  }
}

// cd "C:\Users\WIN 10\my-project\scripts"
// .\install-wrapper.ps1