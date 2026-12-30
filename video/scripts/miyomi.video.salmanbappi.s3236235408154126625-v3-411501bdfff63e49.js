/* SPDX-License-Identifier: Apache-2.0
 * Miyomi contributors: portable synchronous SDK v1 helpers, 2026.
 */
function absolute(base, value) {
    if (/^https:\/\//.test(value)) return value;
    if (/^\/\//.test(value)) return "https:" + value;
    if (/^[a-z]+:/i.test(value)) throw new Error("Unsupported URL scheme");
    var origin = /^(https:\/\/[^/]+)/.exec(base);
    if (!origin) throw new Error("HTTPS URL required");
    var path = value.charAt(0) === "/" ? value : base.replace(/[?#].*$/, "").replace(/[^/]*$/, "") + value;
    if (path.charAt(0) === "/") path = origin[1] + path;
    var pair = /^(https:\/\/[^/]+)([^?#]*)(.*)$/.exec(path), segments = [];
    pair[2].split("/").forEach(function (part) {
        if (part === "..") segments.pop();
        else if (part !== ".") segments.push(part);
    });
    return pair[1] + segments.join("/") + pair[3];
}
function requestText(url, headers) {
    var response = miyomi.request(url, "GET", headers || {}, null);
    if (!response.ok) throw new Error(response.error || ("HTTP " + response.status));
    return {body: response.body, url: response.finalUrl || url};
}
function requestJSON(url, headers) { return JSON.parse(requestText(url, headers).body); }
function nodes(html, selector) { return miyomi.queryAll(html, selector); }
function first(html, selector) { return nodes(html, selector)[0] || {text: "", html: "", attrs: {}}; }
function cleanDescription(html) {
    if (!html) return "";
    if (html.indexOf("<") < 0) return html;
    return nodes(html, "body").map(function (n) { return n.text; }).join(" ");
}
/* SPDX-License-Identifier: Apache-2.0; Miyomi contributors, 2026.
 * Reads master-playlist metadata only. Never downloads media segments.
 */
function hlsStreams(url, headers, prefix) {
    var doc = requestText(url,headers), lines = doc.body.split(/\r?\n/), result = [];
    if (lines[0].trim() !== "#EXTM3U") throw new Error("Invalid HLS manifest");
    lines.forEach(function(line,i) {
        if (line.indexOf("#EXT-X-STREAM-INF:") !== 0) return;
        var resolution = /RESOLUTION=\d+x(\d+)/.exec(line), label = resolution ? resolution[1] + "p" : "Auto";
        var j = i + 1;
        while (j < lines.length && (!lines[j].trim() || lines[j].charAt(0) === "#")) j++;
        if (j >= lines.length) throw new Error("HLS variant URI missing");
        result.push({url:absolute(doc.url,lines[j].trim()),quality:label,label:prefix + " - " + label,headers:headers});
    });
    return result.length ? result : [{url:doc.url,quality:"Auto",label:prefix + " - Auto",headers:headers}];
}


var CONFIG = {"baseUrl":"https://anime.nexus","language":"en","variant":null};
/* SPDX-License-Identifier: Apache-2.0
 * Adapted from SalmanBappi AnimeNexus.kt and Dto.kt. Modified for SDK v1.
 * External captions use host capabilities; external enrichment and verification remain separate.
 */
var NEXUS_API = "https://api.anime.nexus/api/anime";
function nxHeaders() { return {Origin:CONFIG.baseUrl,Referer:CONFIG.baseUrl + "/",Accept:"application/json, text/plain, */*"}; }
function nxAPI(path) { return requestJSON(NEXUS_API + path,nxHeaders()); }
function nxPoster(data) {
    if (!data || !data.resized) return undefined;
    var map = data.resized, raw = map["640x960"] || map["480x720"] || map["1560x2340"] || map["240x360"] || map[Object.keys(map)[0]];
    return raw ? absolute("https://anime.delivery/",raw) : undefined;
}
function nxMedia(data, url) {
    return {url:url || "/series/" + data.id + "/" + (data.slug || data.id),title:data.name || data.slug || data.id,
        summary:data.description || "", coverUrl:nxPoster(data.poster),
        genres:(data.genres || []).map(function(g) { return g.name; }).filter(function(g) { return !!g; }),
        status:/finished|completed/i.test(data.status || "") ? "completed" : /airing|ongoing/i.test(data.status || "") ? "ongoing" : "unknown"};
}
function nxCatalog(path) {
    var dto = nxAPI(path);
    return {items:dto.data.filter(function(d) { return !!d.id; }).map(function(d) { return nxMedia(d); }),
        hasNextPage:!!dto.meta && dto.meta.current_page < dto.meta.last_page};
}
function getPopular(page) { return nxCatalog("/discover?sort=popular&period=all&page=" + page + "&perPage=20&includes[]=poster&includes[]=genres"); }
function getLatest(page) {
    var audio = miyomi.getPref("pref_latest_audio") || "all";
    return nxCatalog("/latest/all?page=" + page + "&perPage=20" + (audio === "all" ? "" : "&audio=" + encodeURIComponent(audio)));
}
function search(query,page) {
    return query.trim() ? nxCatalog("/shows?search=" + encodeURIComponent(query.trim()) + "&page=" + page + "&perPage=20&includes[]=poster&includes[]=genres") : getPopular(page);
}
function nxId(path) { var parts = path.split("/"); if (!parts[2]) throw new Error("Invalid Nexus identity URL"); return parts[2]; }
function getDetails(url) {
    var dto = nxAPI("/details?id=" + encodeURIComponent(nxId(url)) + "&includes[]=poster&includes[]=genres");
    if (!dto.data) throw new Error("Nexus details missing");
    return nxMedia(dto.data,url);
}
function getEpisodes(url) {
    var results = [], page = 1, last = 1;
    do {
        var dto = nxAPI("/details/episodes?id=" + encodeURIComponent(nxId(url)) + "&page=" + page + "&perPage=50&order=desc");
        last = dto.meta ? dto.meta.last_page : page;
        dto.data.forEach(function(ep) {
            if (!ep.id) return;
            var number = ep.number || 0, tags = [];
            if (ep.is_filler === 1) tags.push("Filler");
            if (ep.is_recap === 1) tags.push("Recap");
            results.push({url:"/watch/" + ep.id + "/" + (ep.slug || ep.id),number:number,
                name:"Episode " + number + (ep.title ? " - " + ep.title.trim() : "") + (tags.length ? " (" + tags.join(", ") + ")" : "")});
        });
        page++;
        if (page > 10 && page <= last) throw new Error("Episode list exceeds bounded SDK v1 request budget; continuation required");
    } while (page <= last);
    return results;
}
function getStreams(url) {
    var dto = nxAPI("/details/episode/stream?id=" + encodeURIComponent(nxId(url)) + "&fillers=true&recaps=true");
    if (!dto.data || !dto.data.hls) throw new Error("Verification required or stream missing; open official source session");
    var subtitles=(dto.data.subtitles || []).map(function(track) {
        var url=track.src || track.url || track.file;
        return url ? {url:absolute(NEXUS_API+"/",url),label:track.label || track.title || track.language || track.lang || track.srcLang || "Subtitle",language:track.language || track.lang || track.srcLang} : null;
    }).filter(function(track) { return track!==null; });
    if (subtitles.length && (typeof miyomi.getCapabilities!=="function" || miyomi.getCapabilities().indexOf("externalSubtitles")<0)) throw new Error("Update Miyomi to play AnimeNexus external subtitles");
    var streams = hlsStreams(dto.data.hls,nxHeaders(),"AnimeNexus"), quality = miyomi.getPref("pref_quality") || "1080";
    streams.sort(function(a,b) { return Number(b.label.indexOf(quality) >= 0) - Number(a.label.indexOf(quality) >= 0); });
    streams.forEach(function(stream) { stream.subtitles=subtitles; });
    return streams;
}
