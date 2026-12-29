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

var CONFIG = {"baseUrl":"https://www.mangaclub.net","language":"pt-BR","options":{"siteLang":"pt-br"},"variant":null};
/* SPDX-License-Identifier: Apache-2.0
 * Adapted from pinned Keiyoushi Mangaverse.kt / Dto.kt. Native language and chapter paths retained.
 */
function mvRequest(url,body,referer) {
    var target = absolute(CONFIG.baseUrl+"/",url), headers = {Referer:referer || CONFIG.baseUrl+"/"};
    if (body != null) { headers["Content-Type"] = "application/x-www-form-urlencoded"; headers["X-Requested-With"] = "XMLHttpRequest"; }
    var result = miyomi.request(target,body == null ? "GET" : "POST",headers,body == null ? null : body);
    if (!result.ok) throw new Error(result.error || "HTTP "+result.status);
    return {body:result.body,url:result.finalUrl || target};
}
function mvIdentity(url) { return absolute(CONFIG.baseUrl+"/",url).replace(/^https:\/\/[^/]+/,""); }
function mvImage(url) { return url ? absolute(CONFIG.baseUrl+"/",url.replace(/-\d+x\d+(?=\.\w+$)/,"")) : undefined; }
function mvMedia(row) {
    var match = /url\('([^']+)'\)/.exec(first(row.html,".series-card-thumb").attrs.style || "");
    if (!row.attrs.href) throw new Error("Mangaverse title URL absent");
    return {url:mvIdentity(row.attrs.href),title:first(row.html,".series-card-title").text,coverUrl:match ? mvImage(match[1]) : undefined};
}
function mvNonce(doc) {
    var script = first(doc.body,"script#mangaverse-load-more-js-extra").html;
    var data = JSON.parse(script.slice(script.indexOf("=")+1).replace(/;\s*$/,""));
    if (!data.nonce) throw new Error("Mangaverse load-more nonce absent");
    return data.nonce;
}
function mvMore(nonce,referer,parameters) {
    var form = [["action","mangaverse_load_more"],["nonce",nonce],["lang",CONFIG.options.siteLang]].concat(parameters);
    var body = form.map(function(p) { return encodeURIComponent(p[0])+"="+encodeURIComponent(p[1]); }).join("&");
    var result = JSON.parse(mvRequest("/wp-admin/admin-ajax.php",body,referer).body).data;
    if (!result || typeof result.html !== "string" || typeof result.has_more !== "boolean") throw new Error("Invalid Mangaverse load-more response");
    return result;
}
function getPopular(page) {
    var path = "/"+CONFIG.options.siteLang+"/", doc = mvRequest(path,null), html = doc.body;
    var more = nodes(html,"#load-more-series-grid").length > 0;
    if (page > 1) { var response = mvMore(mvNonce(doc),doc.url,[["type","series_grid"],["page",page]]); html = response.html; more = response.has_more; }
    return {items:nodes(html,".series-card a.series-card-link").map(mvMedia),hasNextPage:more};
}
function getLatest(page) { throw new Error("The upstream Mangaverse source does not support Latest; use Popular or Search"); }
function search(query,page) {
    if (!query.trim()) return getPopular(page);
    if (page > 1) return {items:[],hasNextPage:false};
    var html = mvRequest("/"+CONFIG.options.siteLang+"/?s="+encodeURIComponent(query.trim())+"&lang="+encodeURIComponent(CONFIG.options.siteLang),null).body;
    return {items:nodes(html,".search-series-results .series-card a.series-card-link").map(mvMedia),hasNextPage:false};
}
function getDetails(url) {
    var doc = mvRequest(url,null);
    return {url:url,title:first(doc.body,"h1.series-title").text,summary:first(doc.body,".series-description").text,
        coverUrl:mvImage(first(doc.body,".series-header-thumbnail img").attrs.src)};
}
function mvChapters(html) {
    return nodes(html,"article.chapter-item a.chapter-link").map(function(row) {
        var name = first(row.html,".chapter-title").text, last = name.slice(name.lastIndexOf(", ")+2), match = /\d+(\.\d+)?/.exec(last);
        return {url:mvIdentity(row.attrs.href),name:name,number:match ? Number(match[0]) : undefined};
    });
}
function getChapters(url) {
    var doc = mvRequest(url,null), chapters = mvChapters(doc.body), button = first(doc.body,"#load-more-series");
    if (button.attrs["data-category"]) {
        var nonce = mvNonce(doc), page = 2, result, rows;
        do {
            result = mvMore(nonce,doc.url,[["type","series"],["page",page++],["category_id",button.attrs["data-category"]],["order","desc"]]);
            rows = mvChapters(result.html); chapters = chapters.concat(rows);
            if (page > 100) throw new Error("Mangaverse chapter list exceeds shared request budget; no partial list returned");
        } while (result.has_more && rows.length);
    }
    return chapters;
}
function getPages(url) {
    var doc = mvRequest(url,null);
    var pages = nodes(doc.body,".entry-content figure > img");
    if (!pages.length) throw new Error("Mangaverse reader images absent");
    return pages.map(function(p) { return {url:absolute(doc.url,p.attrs["data-src"]),headers:{Referer:doc.url}}; });
}
