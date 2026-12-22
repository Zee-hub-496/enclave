import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val signing = Properties().apply {
    val f = rootProject.file("signing/signing.properties")
    if (f.exists()) f.inputStream().use { load(it) }
}

// Web app ki wohi files jo server deta hai, APK ke andar.
val webAssets = layout.buildDirectory.dir("generated/webAssets")
val copyWeb by tasks.registering(Sync::class) {
    val project = rootDir.parentFile
    into(webAssets)
    into("web") {
        from(project.resolve("public")) { exclude("*.apk") }
        into("vendor") {
            from(project.resolve("node_modules/libsodium-sumo/dist/modules-sumo/libsodium-sumo.js")) { rename { "libsodium.js" } }
            from(project.resolve("node_modules/libsodium-wrappers-sumo/dist/modules-sumo/libsodium-wrappers.js")) { rename { "sodium.js" } }
        }
    }
    doLast {
        check(webAssets.get().file("web/vendor/sodium.js").asFile.exists()) { "Pehle upar wale folder mein npm install chalayein" }
    }
}

android {
    namespace = "app.baithak"
    compileSdk = 36

    defaultConfig {
        applicationId = "app.baithak"
        minSdk = 26
        targetSdk = 36
        versionCode = 2
        versionName = "2.0"
        buildConfigField("String", "SERVER", "\"${property("baithak.server")}\"")
    }
    buildFeatures { buildConfig = true }

    if (!signing.isEmpty) signingConfigs.create("release") {
        storeFile = rootProject.file("signing/${signing["file"]}")
        storePassword = signing["password"] as String
        keyAlias = signing["alias"] as String
        keyPassword = signing["password"] as String
    }
    buildTypes.getByName("release") {
        isMinifyEnabled = true
        isShrinkResources = true
        proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        signingConfig = signingConfigs.findByName("release")
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    sourceSets["main"].assets.srcDir(webAssets)
    testOptions.unitTests.isIncludeAndroidResources = true
}

kotlin { compilerOptions { jvmTarget = org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17 } }

tasks.named("preBuild") { dependsOn(copyWeb) }

dependencies {
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    implementation("androidx.core:core:1.16.0")
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.robolectric:robolectric:4.16")
}
