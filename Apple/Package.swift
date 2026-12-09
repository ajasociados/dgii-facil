// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "DGIIFacil",
    defaultLocalization: "es",
    platforms: [
        .macOS(.v14),
        .iOS(.v17)
    ],
    products: [
        .library(name: "DGIIFacilCore", targets: ["DGIIFacilCore"]),
        .executable(name: "DGIIFacilApp", targets: ["DGIIFacilApp"])
    ],
    targets: [
        .target(
            name: "DGIIFacilCore"
        ),
        .executableTarget(
            name: "DGIIFacilApp",
            dependencies: ["DGIIFacilCore"]
        ),
        .testTarget(
            name: "DGIIFacilCoreTests",
            dependencies: ["DGIIFacilCore"]
        )
    ]
)
