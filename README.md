# Miyomi Extensions

Shared JavaScript extension candidates for Miyomi Android and iOS.

Add the matching repository URL in the app, then install sources from Browse → Extensions:

- Comics: `https://raw.githubusercontent.com/Kevin530882/Miyomi-Extensions/main/comic/index.json`
- Videos: `https://raw.githubusercontent.com/Kevin530882/Miyomi-Extensions/main/video/index.json`

This release contains **260 candidates: 224 comics and 36 videos**. All have source-derived Rhino fixture checks, package/script hashes, pinned upstream provenance and classification metadata. Live websites and iOS compatibility still need manual testing. The original 42 samples were reported working by the user; this release does not claim every inventoried source is supported.

Sixteen of the owner's 33 requested source groups are implemented with fixture evidence; 17 remain unported. The full inventory has 3,431 variants. No placeholder entries are offered as working ports. Existing immutable artifact URLs are retained for installed clients.

Keep “Show 18+ sources & extensions” enabled if you want to see restricted sources. HTTP source requests require an updated app and explicit default-off opt-in; repository and extension artifact downloads remain HTTPS-only. The current release has HTTPS source bases.

These are JavaScript packages, not native APKs. Trust scripts only from a publisher you choose. Apache-2.0 source credits and pinned commits are in `NOTICE.json`; artifact integrity is listed in `manifest.json`. Checksums are not publisher signatures.
