// swift-tools-version:5.3
import PackageDescription

let package = Package(
  name: "tauri-plugin-netwatch-mobile",
  platforms: [
    .iOS(.v14),
  ],
  products: [
    .library(
      name: "tauri-plugin-netwatch-mobile",
      type: .static,
      targets: ["tauri-plugin-netwatch-mobile"]
    )
  ],
  dependencies: [
    .package(name: "Tauri", path: "../.tauri/tauri-api")
  ],
  targets: [
    .target(
      name: "tauri-plugin-netwatch-mobile",
      dependencies: [
        .byName(name: "Tauri")
      ],
      path: "Sources"
    )
  ]
)
