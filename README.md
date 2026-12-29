# Miyomi Extensions

Shared JavaScript extension candidates for Miyomi Android and iOS.

Add the matching repository URL in the app, then install sources from Browse → Extensions:

- Comics: `https://raw.githubusercontent.com/Kevin530882/Miyomi-Extensions/main/comic/index.json`
- Videos: `https://raw.githubusercontent.com/Kevin530882/Miyomi-Extensions/main/video/index.json`

This release contains **269 candidates: 233 comics and 36 videos**. All have source-derived Rhino fixture checks, package/script hashes, pinned upstream provenance and classification metadata. Live websites and iOS compatibility still need manual testing. The original 42 samples were reported working by the user; this release does not claim every inventoried source is supported.

Twenty-five of the owner's 33 requested source groups have fixture-tested handlers; eight remain unported with documented host/provenance/playback blockers. No requested group remains unreviewed. The full inventory has 3,431 variants. No placeholder entries are offered as working ports. Existing immutable artifact URLs are retained for installed clients.

New comic candidates: Kissmanga.in, Manga District, MangaGeko, MangaFox, Mangahere, Manhwatop, Toonily, ToonTop and Vortex Scans. Madara readers require the updated app's parent-title argument. Protected readers remain unsupported. MangaFox/Mangahere use public mobile readers only; unavailable or desktop-only chapters fail explicitly.

Keep “Show 18+ sources & extensions” enabled if you want to see restricted sources. HTTP source requests require an updated app and explicit default-off opt-in; repository and extension artifact downloads remain HTTPS-only. The current release has HTTPS source bases.

These are JavaScript packages, not native APKs. Trust scripts only from a publisher you choose. Apache-2.0 source credits and pinned commits are in `NOTICE.json`; artifact integrity is listed in `manifest.json`. Checksums are not publisher signatures.
