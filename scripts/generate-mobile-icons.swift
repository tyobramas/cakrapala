#!/usr/bin/env swift
// Generates pixel-perfect Bumantara prestige native App Icons & Dark Splash Screens
// for Android (`android/app/src/main/res/`) and iOS (`ios/App/App/Assets.xcassets/`)
// directly from `public/bumantara-icon.jpg` using macOS CoreGraphics + AppKit.

import Foundation
import AppKit
import CoreGraphics

let root = FileManager.default.currentDirectoryPath
let iconPath = "\(root)/public/bumantara-icon.jpg"
let milkyWayPath = "\(root)/public/textures/milkyway.jpg"

guard let iconImage = NSImage(contentsOfFile: iconPath),
      let iconCg = iconImage.cgImage(forProposedRect: nil, context: nil, hints: nil) else {
    fputs("❌ Unable to load \(iconPath)\n", stderr)
    exit(1)
}

let milkyWayCg: CGImage? = {
    guard let img = NSImage(contentsOfFile: milkyWayPath) else { return nil }
    return img.cgImage(forProposedRect: nil, context: nil, hints: nil)
}()

func savePng(_ cgImage: CGImage, to relativePath: String) {
    let fullPath = "\(root)/\(relativePath)"
    let rep = NSBitmapImageRep(cgImage: cgImage)
    guard let data = rep.representation(using: .png, properties: [:]) else {
        fputs("❌ Failed encoding PNG for \(relativePath)\n", stderr)
        return
    }
    do {
        try data.write(to: URL(fileURLWithPath: fullPath))
    } catch {
        fputs("❌ Failed writing \(relativePath): \(error)\n", stderr)
    }
}

/// Renders a square full-bleed icon (used for iOS AppIcon 1024x1024 and Android legacy icons)
/// or an Android adaptive foreground icon with safe-zone scaling + soft vignette into #01030A.
func renderAppIcon(size: Int, scale: CGFloat, adaptiveSafeMask: Bool) -> CGImage? {
    let colorSpace = CGColorSpaceCreateDeviceRGB()
    let bitmapInfo = CGImageAlphaInfo.premultipliedLast.rawValue
    guard let ctx = CGContext(
        data: nil,
        width: size,
        height: size,
        bitsPerComponent: 8,
        bytesPerRow: size * 4,
        space: colorSpace,
        bitmapInfo: bitmapInfo
    ) else { return nil }

    let s = CGFloat(size)

    // Deep pitch-black obsidian base matching outer icon space (#01030A)
    ctx.setFillColor(CGColor(red: 0.004, green: 0.012, blue: 0.039, alpha: 1.0))
    ctx.fill(CGRect(x: 0, y: 0, width: s, height: s))

    ctx.interpolationQuality = .high
    let side = s * scale
    let rect = CGRect(x: (s - side) * 0.5, y: (s - side) * 0.5, width: side, height: side)

    if adaptiveSafeMask {
        ctx.saveGState()
        // Clip gently inside a circle so outer edges blend seamlessly with #01030A background
        let clipPath = CGPath(ellipseIn: rect.insetBy(dx: side * 0.02, dy: side * 0.02), transform: nil)
        ctx.addPath(clipPath)
        ctx.clip()
        ctx.draw(iconCg, in: rect)
        ctx.restoreGState()

        // Soft radial vignette feathering the outer edge of the emblem into #01030A
        let colors = [
            CGColor(red: 0.004, green: 0.012, blue: 0.039, alpha: 0.0),
            CGColor(red: 0.004, green: 0.012, blue: 0.039, alpha: 0.0),
            CGColor(red: 0.004, green: 0.012, blue: 0.039, alpha: 1.0),
        ] as CFArray
        let locs: [CGFloat] = [0.0, 0.72, 1.0]
        if let grad = CGGradient(colorsSpace: colorSpace, colors: colors, locations: locs) {
            let center = CGPoint(x: s * 0.5, y: s * 0.5)
            ctx.drawRadialGradient(
                grad,
                startCenter: center,
                startRadius: 0,
                endCenter: center,
                endRadius: side * 0.5,
                options: [.drawsAfterEndLocation]
            )
        }
    } else {
        ctx.draw(iconCg, in: rect)
    }

    return ctx.makeImage()
}

/// Renders a luxury dark-space Bumantara Splash Screen with seamless feathered Milky Way crest
/// and crisp tracked BUMANTARA wordmark underneath.
func renderSplash(width: Int, height: Int, showWordmark: Bool) -> CGImage? {
    let rep = NSBitmapImageRep(
        bitmapDataPlanes: nil,
        pixelsWide: width,
        pixelsHigh: height,
        bitsPerSample: 8,
        samplesPerPixel: 4,
        hasAlpha: true,
        isPlanar: false,
        colorSpaceName: .deviceRGB,
        bytesPerRow: width * 4,
        bitsPerPixel: 32
    )
    guard let bitmap = rep, let nsCtx = NSGraphicsContext(bitmapImageRep: bitmap) else {
        return nil
    }

    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = nsCtx
    let ctx = nsCtx.cgContext
    let w = CGFloat(width)
    let h = CGFloat(height)
    let minDim = min(w, h)
    let colorSpace = CGColorSpaceCreateDeviceRGB()

    // 1. Full-bleed Milky Way Panorama backdrop (CENTER_CROP aspect fill) + obsidian cinema vignette
    ctx.setFillColor(CGColor(red: 0.002, green: 0.005, blue: 0.015, alpha: 1.0))
    ctx.fill(CGRect(x: 0, y: 0, width: w, height: h))

    if let mw = milkyWayCg {
        let imgW = CGFloat(mw.width)
        let imgH = CGFloat(mw.height)
        let scale = max(w / imgW, h / imgH)
        let drawW = imgW * scale
        let drawH = imgH * scale
        let drawRect = CGRect(x: (w - drawW) * 0.5, y: (h - drawH) * 0.5, width: drawW, height: drawH)
        ctx.saveGState()
        ctx.interpolationQuality = .high
        ctx.setAlpha(0.82)
        ctx.draw(mw, in: drawRect)
        ctx.restoreGState()
    }

    // Warm obsidian radial cinema vignette so center Milky Way & Bumantara crest glow cleanly
    let vigColors = [
        CGColor(red: 0.04, green: 0.05, blue: 0.12, alpha: 0.28),
        CGColor(red: 0.004, green: 0.010, blue: 0.028, alpha: 0.62),
        CGColor(red: 0.001, green: 0.004, blue: 0.014, alpha: 0.92),
    ] as CFArray
    if let vGrad = CGGradient(colorsSpace: colorSpace, colors: vigColors, locations: [0.0, 0.55, 1.0]) {
        let center = CGPoint(x: w * 0.5, y: h * 0.52)
        ctx.drawRadialGradient(
            vGrad,
            startCenter: center,
            startRadius: 0,
            endCenter: center,
            endRadius: max(w, h) * 0.68,
            options: [.drawsAfterEndLocation]
        )
    }

    // 2. Centered Bumantara prestige circular emblem with champagne-gold halo & rim
    let emblemSize = minDim * (showWordmark ? 0.34 : 0.24)
    let centerY = h * (showWordmark ? 0.58 : 0.5)
    let emblemRect = CGRect(
        x: (w - emblemSize) * 0.5,
        y: centerY - emblemSize * 0.5,
        width: emblemSize,
        height: emblemSize
    )

    // Subtle champagne-gold glow behind medallion
    let haloColors = [
        CGColor(red: 0.91, green: 0.78, blue: 0.51, alpha: 0.26),
        CGColor(red: 0.91, green: 0.78, blue: 0.51, alpha: 0.0),
    ] as CFArray
    if let hGrad = CGGradient(colorsSpace: colorSpace, colors: haloColors, locations: [0.0, 1.0]) {
        let center = CGPoint(x: w * 0.5, y: centerY)
        ctx.drawRadialGradient(
            hGrad,
            startCenter: center,
            startRadius: emblemSize * 0.32,
            endCenter: center,
            endRadius: emblemSize * 0.85,
            options: []
        )
    }

    ctx.saveGState()
    ctx.interpolationQuality = .high
    let circlePath = CGPath(ellipseIn: emblemRect, transform: nil)
    ctx.addPath(circlePath)
    ctx.clip()
    ctx.draw(iconCg, in: emblemRect)
    ctx.restoreGState()

    // Crisp champagne-gold outer medallion ring + subtle astrolabe halo circle
    ctx.saveGState()
    ctx.setStrokeColor(CGColor(red: 0.91, green: 0.78, blue: 0.51, alpha: 0.58))
    ctx.setLineWidth(max(1.5, minDim * 0.003))
    ctx.strokeEllipse(in: emblemRect)

    let outerHaloRect = emblemRect.insetBy(dx: -emblemSize * 0.14, dy: -emblemSize * 0.14)
    ctx.setStrokeColor(CGColor(red: 0.91, green: 0.78, blue: 0.51, alpha: 0.24))
    ctx.setLineWidth(max(1.0, minDim * 0.0018))
    ctx.strokeEllipse(in: outerHaloRect)
    ctx.restoreGState()

    // 3. Crisp luxury tracked wordmark underneath (for landscape/portrait splashes)
    if showWordmark {
        let titleFontSize = max(14, minDim * 0.055)
        let subFontSize = max(9, minDim * 0.024)

        let titleFont = NSFont.systemFont(ofSize: titleFontSize, weight: .medium)
        let titleAttrs: [NSAttributedString.Key: Any] = [
            .font: titleFont,
            .foregroundColor: NSColor(calibratedRed: 0.96, green: 0.97, blue: 1.0, alpha: 0.96),
            .kern: titleFontSize * 0.36,
        ]
        let titleStr = NSAttributedString(string: "BUMANTARA", attributes: titleAttrs)
        let titleSize = titleStr.size()
        let titleY = emblemRect.minY - titleSize.height - minDim * 0.045
        titleStr.draw(at: NSPoint(x: (w - titleSize.width) * 0.5, y: titleY))

        let subFont = NSFont.monospacedSystemFont(ofSize: subFontSize, weight: .regular)
        let subAttrs: [NSAttributedString.Key: Any] = [
            .font: subFont,
            .foregroundColor: NSColor(calibratedRed: 0.85, green: 0.75, blue: 0.56, alpha: 0.78),
            .kern: subFontSize * 0.28,
        ]
        let subStr = NSAttributedString(string: "DEEP SPACE OBSERVATORY", attributes: subAttrs)
        let subSize = subStr.size()
        let subY = titleY - subSize.height - minDim * 0.018
        subStr.draw(at: NSPoint(x: (w - subSize.width) * 0.5, y: subY))
    }

    NSGraphicsContext.restoreGraphicsState()
    return bitmap.cgImage
}

// 1. Android launcher icons (standard + round + adaptive foreground with safe-zone margin)
let androidDensities: [(String, Int, Int)] = [
    ("mdpi", 48, 108),
    ("hdpi", 72, 162),
    ("xhdpi", 96, 216),
    ("xxhdpi", 144, 324),
    ("xxxhdpi", 192, 432),
]

for (d, iconPx, fgPx) in androidDensities {
    if let img = renderAppIcon(size: iconPx, scale: 0.96, adaptiveSafeMask: false) {
        savePng(img, to: "android/app/src/main/res/mipmap-\(d)/ic_launcher.png")
        savePng(img, to: "android/app/src/main/res/mipmap-\(d)/ic_launcher_round.png")
    }
    if let fg = renderAppIcon(size: fgPx, scale: 0.72, adaptiveSafeMask: true) {
        savePng(fg, to: "android/app/src/main/res/mipmap-\(d)/ic_launcher_foreground.png")
    }
}

// 2. Android minimal obsidian splash placeholders (16x16 <1 KB each; OS SplashScreen transitions directly into animated Title Screen — saves ~16.8 MB in APK!)
func renderSolidObsidian(size: Int) -> CGImage? {
    let colorSpace = CGColorSpaceCreateDeviceRGB()
    guard let ctx = CGContext(
        data: nil,
        width: size,
        height: size,
        bitsPerComponent: 8,
        bytesPerRow: size * 4,
        space: colorSpace,
        bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
    ) else { return nil }
    ctx.setFillColor(CGColor(red: 0.0, green: 0.004, blue: 0.016, alpha: 1.0))
    ctx.fill(CGRect(x: 0, y: 0, width: size, height: size))
    return ctx.makeImage()
}

let androidSplashPaths: [String] = [
    "android/app/src/main/res/drawable/splash.png",
    "android/app/src/main/res/drawable-land-mdpi/splash.png",
    "android/app/src/main/res/drawable-land-hdpi/splash.png",
    "android/app/src/main/res/drawable-land-xhdpi/splash.png",
    "android/app/src/main/res/drawable-land-xxhdpi/splash.png",
    "android/app/src/main/res/drawable-land-xxxhdpi/splash.png",
    "android/app/src/main/res/drawable-port-mdpi/splash.png",
    "android/app/src/main/res/drawable-port-hdpi/splash.png",
    "android/app/src/main/res/drawable-port-xhdpi/splash.png",
    "android/app/src/main/res/drawable-port-xxhdpi/splash.png",
    "android/app/src/main/res/drawable-port-xxxhdpi/splash.png",
]

if let solid = renderSolidObsidian(size: 16) {
    for rel in androidSplashPaths {
        savePng(solid, to: rel)
    }
}

// 3. iOS App Icon (1024x1024 full-bleed) & Dark Splash Screens
if let iosIcon = renderAppIcon(size: 1024, scale: 1.0, adaptiveSafeMask: false) {
    savePng(iosIcon, to: "ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png")
}

if let iosSplash = renderSplash(width: 2732, height: 2732, showWordmark: true) {
    savePng(iosSplash, to: "ios/App/App/Assets.xcassets/Splash.imageset/splash-2732x2732.png")
    savePng(iosSplash, to: "ios/App/App/Assets.xcassets/Splash.imageset/splash-2732x2732-1.png")
    savePng(iosSplash, to: "ios/App/App/Assets.xcassets/Splash.imageset/splash-2732x2732-2.png")
}

print("✅ Generated Bumantara prestige App Icons & Dark Splash Screens for Android and iOS.")
