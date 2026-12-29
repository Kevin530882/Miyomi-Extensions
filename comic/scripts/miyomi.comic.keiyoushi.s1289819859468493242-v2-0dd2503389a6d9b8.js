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

var CONFIG = {"baseUrl":"https://mahoushoujobu.com","language":"pl","variant":"magicaltranslators"};
/* SPDX-License-Identifier: Apache-2.0
 * Adapted from Keiyoushi multisrc/guya Guya.kt and Dto.kt; see NOTICE.json.
 * Modified: synchronous shared SDK, unit identity-only page resolution, preference persistence.
 */
function series(slug) { return requestJSON(CONFIG.baseUrl + "/api/series/" + slug + "/", {"X-Requested-With": "XMLHttpRequest"}); }
function guyaMedia(title, data) {
    return {url: data.slug, title: title || data.title, coverUrl: data.cover ? absolute(CONFIG.baseUrl + "/", data.cover) : undefined,
        author: data.author, artist: data.artist, summary: cleanDescription(data.description)};
}
function guyaCatalog(query, latest, page) {
    if (page > 1) return {items: [], hasNextPage: false};
    var payload = requestJSON(CONFIG.baseUrl + "/api/get_all_series/", {"X-Requested-With": "XMLHttpRequest"});
    var titles = Object.keys(payload);
    if (latest) titles.sort(function (a, b) { return (payload[b].last_updated || 0) - (payload[a].last_updated || 0); });
    return {items: titles.filter(function (title) {
        var slug = payload[title].slug;
        if (CONFIG.variant === "magicaltranslators") {
            if (CONFIG.language === "es" && !/-ES$/.test(slug)) return false;
            if (CONFIG.language === "pl" && !/-PL$/.test(slug)) return false;
            if (CONFIG.language === "en" && /-(ES|PL)$/.test(slug)) return false;
        }
        return query.indexOf("slug:") === 0 ? slug === query.substring(5) : title.toLowerCase().indexOf(query.toLowerCase()) >= 0;
    }).map(function (title) { return guyaMedia(title, payload[title]); }), hasNextPage: false};
}
function getPopular(page) { return guyaCatalog("", false, page); }
function getLatest(page) { return guyaCatalog("", true, page); }
function search(query, page) { return guyaCatalog(query, false, page); }
function getDetails(url) { var data = series(url); return guyaMedia(data.title, data); }
function guyaGroup(data, chapter) {
    var groups = Object.keys(chapter.groups), sort = chapter.preferred_sort || data.preferred_sort || groups;
    var preferred = miyomi.getPref("SCANLATOR_PREFERENCE");
    if (preferred && chapter.groups[preferred]) return preferred;
    for (var i = 0; i < sort.length; i++) if (chapter.groups[sort[i]]) return sort[i];
    if (!groups.length) throw new Error("Chapter has no scanlation groups");
    return groups[0];
}
function getChapters(url) {
    var data = series(url), units = [];
    Object.keys(data.chapters).forEach(function (number) {
        var chapter = data.chapters[number];
        var groups = (chapter.preferred_sort || data.preferred_sort) ? [guyaGroup(data, chapter)] : Object.keys(chapter.groups);
        groups.forEach(function (group) {
            units.push({url: data.slug + "/" + number, name: number + " - " + chapter.title,
                number: Number(number), scanlator: data.groups[group] || group});
        });
    });
    return units.reverse();
}
function getPages(url) {
    var parts = url.split("/"), data = series(parts[0]), chapter = data.chapters[parts[1]];
    if (!chapter) throw new Error("Chapter missing");
    var groups = Object.keys(chapter.groups);
    // SDK v1 supplies only the URL, while upstream allows duplicate URLs per scanlator.
    if (groups.length > 1 && !chapter.preferred_sort && !data.preferred_sort)
        throw new Error("SDK v1 cannot distinguish scanlators sharing one chapter URL");
    var group = guyaGroup(data, chapter);
    return chapter.groups[group].map(function (filename) {
        return {url: CONFIG.baseUrl + "/media/manga/" + data.slug + "/chapters/" + chapter.folder + "/" + group + "/" + filename,
            headers: {Referer: CONFIG.baseUrl + "/"}};
    });
}
