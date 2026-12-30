# Miyomi Extensions

Updated hosts show **103 extension packages containing 273 source variants**. Multi-language packages follow their original upstream package membership: MyReadingManga is one install row with 32 language sources. Refresh the feeds after rebuilding both apps. AnimeNexus external captions and ChineseAnime fMP4 master playlists are enabled for the updated hosts; live playback and remaining site 403s still need device acceptance.

Shared JavaScript extension candidates for Miyomi Android and iOS.

Add the matching repository URL in the app, then install sources from Browse → Extensions:

- Comics: `https://raw.githubusercontent.com/Kevin530882/Miyomi-Extensions/main/comic/index.json`
- Videos: `https://raw.githubusercontent.com/Kevin530882/Miyomi-Extensions/main/video/index.json`

This candidate bundle contains **273 candidates: 235 comics and 38 videos**. All have source-derived Rhino fixture checks, package/script hashes, pinned upstream provenance and classification metadata. Live websites and iOS compatibility still need manual testing. The original 42 samples were reported working by the user; this release does not claim every inventoried source is supported.

Twenty-nine of the owner's 33 requested source groups have fixture-tested handlers; Mangago, Movy, AniWave and Flixer remain unported with protected resolver paths unsupported. No requested group remains unreviewed. The full inventory has 3,431 variants. No placeholder entries are offered as working ports. Existing immutable artifact URLs are retained for installed clients.

Asura Scans, Coomer, ChineseAnime and Yuzono Movies Mod require updated app host capabilities. Old clients report an update-required error for these sources. Asura assembles explicit image tiles and excludes locked chapters; Coomer uses a native streamed creator catalogue and the default first 50-post chapter window. ChineseAnime supports public Dailymotion/Vatchus streams with captions, retaining HLS masters; protected hosters and fMP4/separate-audio conversion remain unsupported. Movies Mod supports public form/meta redirects and direct CDN/HLS playback, excluding Google Drive/worker/Telegram/ZIP paths. iOS external captions currently render only in the foreground player, not system PiP. Both apps still need real source/device acceptance; no app binary is included here.

New comic candidates: Kissmanga.in, Manga District, MangaGeko, MangaFox, Mangahere, Manhwatop, Toonily, ToonTop and Vortex Scans. Madara readers require the updated app's parent-title argument. Protected readers remain unsupported. MangaFox/Mangahere use public mobile readers only; unavailable or desktop-only chapters fail explicitly.

Keep “Show 18+ sources & extensions” enabled if you want to see restricted sources. HTTP source requests require an updated app and explicit default-off opt-in; repository and extension artifact downloads remain HTTPS-only. The current release has HTTPS source bases.

These are JavaScript packages, not native APKs. Trust scripts only from a publisher you choose. Apache-2.0 source credits and pinned commits are in `NOTICE.json`; artifact integrity is listed in `manifest.json`. Checksums are not publisher signatures.

## Device regression update

The current candidate update includes canonical Asura public paths, Comic Asura semantic detail parsing, MangaFox/Mangahere HTTPS normalization, duplicate MangaBox chapter filtering, ToonTop image Referer and Movies Mod rate-limit handling. Rebuild the local Android/iOS hosts for the accompanying runtime, URL validation, database, image and layout fixes. Physical-device acceptance is pending; remaining HTTP denials are not certified fixed by fixtures.
