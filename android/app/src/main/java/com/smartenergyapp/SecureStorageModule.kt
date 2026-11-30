package com.smartenergyapp

import android.content.Context
import android.content.SharedPreferences
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

class SecureStorageModule(reactContext: ReactApplicationContext) : ReactContextBaseJavaModule(reactContext) {

    private val PREFS_NAME = "smart_energy_secure_prefs"
    private val KEY_ALIAS = "SmartEnergyKeyAlias"
    private val ANDROID_KEYSTORE = "AndroidKeyStore"
    private val TRANSFORMATION = "AES/GCM/NoPadding"
    private val IV_SEPARATOR = "]"

    override fun getName(): String {
        return "SecureStorage"
    }

    private fun getEncryptedPreferences(): SharedPreferences? {
        return try {
            val masterKey = MasterKey.Builder(reactApplicationContext)
                .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
                .build()

            EncryptedSharedPreferences.create(
                reactApplicationContext,
                PREFS_NAME,
                masterKey,
                EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
                EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
            )
        } catch (e: Throwable) {
            null
        }
    }

    private fun getOrCreateSecretKey(): SecretKey {
        val keyStore = KeyStore.getInstance(ANDROID_KEYSTORE)
        keyStore.load(null)

        if (!keyStore.containsAlias(KEY_ALIAS)) {
            val keyGenerator = KeyGenerator.getInstance(
                KeyProperties.KEY_ALGORITHM_AES,
                ANDROID_KEYSTORE
            )
            val keyGenSpec = KeyGenParameterSpec.Builder(
                KEY_ALIAS,
                KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
            )
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build()
            keyGenerator.init(keyGenSpec)
            return keyGenerator.generateKey()
        }

        val entry = keyStore.getEntry(KEY_ALIAS, null) as KeyStore.SecretKeyEntry
        return entry.secretKey
    }

    private fun encryptWithKeystore(plainText: String): String {
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.ENCRYPT_MODE, getOrCreateSecretKey())
        val iv = cipher.iv
        val encryption = cipher.doFinal(plainText.toByteArray(Charsets.UTF_8))
        val ivB64 = Base64.encodeToString(iv, Base64.NO_WRAP)
        val encB64 = Base64.encodeToString(encryption, Base64.NO_WRAP)
        return "$ivB64$IV_SEPARATOR$encB64"
    }

    private fun decryptWithKeystore(encryptedText: String): String? {
        val parts = encryptedText.split(IV_SEPARATOR)
        if (parts.size != 2) return null
        val iv = Base64.decode(parts[0], Base64.NO_WRAP)
        val cipherBytes = Base64.decode(parts[1], Base64.NO_WRAP)

        val cipher = Cipher.getInstance(TRANSFORMATION)
        val spec = GCMParameterSpec(128, iv)
        cipher.init(Cipher.DECRYPT_MODE, getOrCreateSecretKey(), spec)
        val decrypted = cipher.doFinal(cipherBytes)
        return String(decrypted, Charsets.UTF_8)
    }

    private fun getFallbackPrefs(): SharedPreferences {
        return reactApplicationContext.getSharedPreferences("smart_energy_keystore_prefs", Context.MODE_PRIVATE)
    }

    @ReactMethod
    fun setItem(key: String, value: String, promise: Promise) {
        try {
            val encPrefs = getEncryptedPreferences()
            if (encPrefs != null) {
                encPrefs.edit().putString(key, value).apply()
                promise.resolve(true)
                return
            }

            // Fallback directly to Android Keystore AES-GCM
            val encryptedValue = encryptWithKeystore(value)
            getFallbackPrefs().edit().putString(key, encryptedValue).apply()
            promise.resolve(true)
        } catch (e: Throwable) {
            promise.reject("SECURE_STORAGE_SET_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun getItem(key: String, promise: Promise) {
        try {
            val encPrefs = getEncryptedPreferences()
            if (encPrefs != null) {
                val value = encPrefs.getString(key, null)
                promise.resolve(value)
                return
            }

            // Fallback directly to Android Keystore AES-GCM
            val stored = getFallbackPrefs().getString(key, null)
            if (stored == null) {
                promise.resolve(null)
                return
            }
            val decrypted = decryptWithKeystore(stored)
            promise.resolve(decrypted)
        } catch (e: Throwable) {
            promise.reject("SECURE_STORAGE_GET_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun removeItem(key: String, promise: Promise) {
        try {
            val encPrefs = getEncryptedPreferences()
            if (encPrefs != null) {
                encPrefs.edit().remove(key).apply()
            }
            getFallbackPrefs().edit().remove(key).apply()
            promise.resolve(true)
        } catch (e: Throwable) {
            promise.reject("SECURE_STORAGE_REMOVE_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun clear(promise: Promise) {
        try {
            val encPrefs = getEncryptedPreferences()
            if (encPrefs != null) {
                encPrefs.edit().clear().apply()
            }
            getFallbackPrefs().edit().clear().apply()
            promise.resolve(true)
        } catch (e: Throwable) {
            promise.reject("SECURE_STORAGE_CLEAR_ERROR", e.message, e)
        }
    }
}
