plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val defaultAppUrl = "https://ais-pre-qnkfwrkfpy7kagrmw2kvgz-1019937991973.asia-southeast1.run.app"
val configuredAppUrl = (
    System.getenv("APP_URL")?.takeIf { it.isNotBlank() }
        ?: project.findProperty("APP_URL")?.toString()?.takeIf { it.isNotBlank() }
        ?: defaultAppUrl
    ).trim().replace("\"", "").ifBlank { defaultAppUrl }

android {
    namespace = "com.imrantv.astro"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.imrantv.astro"
        minSdk = 28 // Android 9 Pie & above — Phones, Tablets, Foldables & Android TV Box TX6
        targetSdk = 34
        versionCode = 3
        versionName = "1.2.0"
        buildConfigField("String", "APP_URL", "\"$configuredAppUrl\"")
    }

    buildFeatures {
        buildConfig = true
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
        debug {
            isMinifyEnabled = false
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.activity:activity-ktx:1.9.2")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.leanback:leanback:1.0.0")
    implementation("androidx.media3:media3-exoplayer:1.4.1")
    implementation("androidx.media3:media3-exoplayer-hls:1.4.1")
    implementation("androidx.media3:media3-ui:1.4.1")
}
