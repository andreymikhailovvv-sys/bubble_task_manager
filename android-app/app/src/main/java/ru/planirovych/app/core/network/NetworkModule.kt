package ru.planirovych.app.core.network

import android.content.Context
import com.jakewharton.retrofit2.converter.kotlinx.serialization.asConverterFactory
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import java.util.concurrent.TimeUnit
import okhttp3.logging.HttpLoggingInterceptor
import retrofit2.Retrofit
import ru.planirovych.app.BuildConfig

object NetworkModule {
    fun api(context: Context): PlanirovychApi {
        val json = Json { ignoreUnknownKeys = true; coerceInputValues = true; explicitNulls = false }
        val client = OkHttpClient.Builder()
            .cookieJar(PersistentCookieJar(context))
            // Task and general AI streams can take several minutes.
            // Keep ordinary API timeouts unchanged.
            .addInterceptor { chain ->
                val taskAiSend=chain.request().method=="POST" &&
                    Regex(".*/api/tasks/[^/]+/ai-chat$").matches(
                        chain.request().url.encodedPath)
                val generalAiSend=chain.request().method=="POST" &&
                    chain.request().url.encodedPath.endsWith("/api/ai-chat")
                val voiceTranscription=chain.request().method=="POST" &&
                    chain.request().url.encodedPath.endsWith("/api/ai/audio/transcribe")
                when {
                    chain.request().url.encodedPath.endsWith("/api/workspace/changes") ->
                        chain.withReadTimeout(65,TimeUnit.SECONDS).proceed(chain.request())
                    taskAiSend||generalAiSend ->
                        chain.withReadTimeout(240,TimeUnit.SECONDS)
                            .proceed(chain.request())
                    voiceTranscription || chain.request().url.encodedPath.endsWith("/api/android/notification-analysis") ->
                        chain.withReadTimeout(90,TimeUnit.SECONDS)
                            .proceed(chain.request())
                    else -> chain.proceed(chain.request())
                }
            }
            .addInterceptor(HttpLoggingInterceptor().apply { level = if (BuildConfig.DEBUG) HttpLoggingInterceptor.Level.BASIC else HttpLoggingInterceptor.Level.NONE })
            .build()
        return Retrofit.Builder().baseUrl(BuildConfig.API_BASE_URL).client(client)
            .addConverterFactory(json.asConverterFactory("application/json".toMediaType())).build().create(PlanirovychApi::class.java)
    }
}
