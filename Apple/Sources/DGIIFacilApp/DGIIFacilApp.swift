import SwiftUI

@main
struct DGIIFacilApp: App {
    var body: some Scene {
        WindowGroup {
            ContentView()
        }
        #if os(macOS)
        .defaultSize(width: 1280, height: 840)
        #endif
    }
}
