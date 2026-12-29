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

var CONFIG = {"baseUrl":"https://nhentai.xxx","language":"ja","options":{"mangaLang":"japanese"},"variant":"xxx"};
/* SPDX-License-Identifier: Apache-2.0
 * Adapted from pinned Keiyoushi GalleryAdults, NHentaiTo, NHentaiXXX and image helpers.
 * Modified: SDK v1; no guessed pages if load-more fails, no native binary retry interceptors.
 */
function ngDocument(url) { return requestText(absolute(CONFIG.baseUrl+"/",url)); }
function ngIdentity(url) { return url.replace(/^https:\/\/[^/]+/,""); }
function ngImage(row,base) {
    var image=row.attrs["data-cfsrc"] || row.attrs["data-src"] || row.attrs["data-lazy-src"] || (row.attrs.srcset || "").split(" ")[0] || row.attrs.src;
    return image ? absolute(base,image) : undefined;
}
function ngLanguage() { return CONFIG.options.mangaLang; }
function ngCatalog(kind,query,page) {
    if (/^\d+$/.test(query)) return {items:[getDetails("/g/"+query+"/")],hasNextPage:false};
    var url, lang=ngLanguage();
    if(CONFIG.variant==="to") url="/search?q="+encodeURIComponent(query || "*")+"&sort="+(kind==="popular" ? "most-favorited" : kind==="latest" ? "newest" : "relevance")+"&lang="+lang+"&page="+page;
    else if (query.trim() || (kind==="popular" && !lang)) {
        var q=query.trim().replace(/,\s*/g,",").replace(/\s+/g,"+");
        url="/search/?key="+q+"&sort=popular&page="+page;
    } else url="/"+(lang ? "language/"+lang+"/" : "")+(kind==="popular" ? "popular/" : "")+"?page="+page;
    var doc=ngDocument(url), selector=CONFIG.variant==="to" ? ".gallery a:not([rel~=sponsored])" : ".galleries_box .gallery_item, .fav_item";
    var next=nodes(doc.body,CONFIG.variant==="to" ? "a.next" : ".pagination li.active + li:not(.disabled), a[rel=next]").length>0;
    var items=nodes(doc.body,selector).map(function(row) {
        var href=CONFIG.variant==="to" ? row.attrs.href : first(row.html,"a").attrs.href;
        var title=first(row.html,".caption").text;
        if(!href || !title) return null;
        if (miyomi.getPref("short_title")) title=title.replace(/\[[^\]]*\]|[({][^)}]*[)}]/g,"").trim();
        return {url:ngIdentity(absolute(doc.url,href)),title:title,coverUrl:ngImage(first(row.html,"img"),doc.url),_language:row.attrs["data-languages"]};
    }).filter(function(row) { return !!row; });
    if(CONFIG.variant==="xxx" && kind==="search" && lang) {
        var code={english:"1",japanese:"2",chinese:"3"}[lang], filtered=items.filter(function(row) { return row._language===code; });
        items=filtered.length || !next ? filtered : items.slice(0,1);
    }
    items.forEach(function(row) { delete row._language; });
    return {items:items,hasNextPage:next};
}
function getPopular(page) { return ngCatalog("popular","",page); }
function getLatest(page) { return ngCatalog("latest","",page); }
function search(query,page) { return query.trim() ? ngCatalog("search",query,page) : getPopular(page); }
function ngInfo(html,label) {
    var selector=CONFIG.variant==="to" ? "#info-block .field-name:contains("+label+") .tags a" : ".tags:contains("+label+") a.tag_btn";
    var names=[];
    nodes(html,selector).forEach(function(row) {
        var name=first(row.html,CONFIG.variant==="to" ? ".name" : ".tag_name").text;
        if(name) names.push(name);
        var split=first(row.html,".split_tag").text.replace(/^\| /,"").trim();
        if(split) names.push(split);
    });
    return names.sort();
}
function ngDetailRoot(doc) { return first(doc.body,CONFIG.variant==="to" ? "#bigcontainer" : ".gallery_top"); }
function getDetails(url) {
    var doc=ngDocument(url), root=ngDetailRoot(doc), title=first(root.html,"h1").text;
    if (!title) throw new Error("Gallery details absent");
    return {url:url,title:title,coverUrl:ngImage(first(root.html,CONFIG.variant==="to" ? "#cover img" : ".cover img"),doc.url),status:"completed",genres:ngInfo(root.html,"Tags"),author:(ngInfo(root.html,"Artists").length ? ngInfo(root.html,"Artists") : ngInfo(root.html,"Groups")).join(", ")};
}
function getChapters(url) { var doc=ngDocument(url); return [{url:ngIdentity(doc.url),name:"Chapter",scanlator:ngInfo(ngDetailRoot(doc).html,"Groups").join(", ")}]; }
function ngInput(doc,name) { return first(doc,"input[id="+name+"]").attrs.value || ""; }
function getPages(url) {
    var doc=ngDocument(url), script=first(doc.body,"script:containsData(parseJSON)").html, json;
    if (script) {
        if(CONFIG.variant==="xxx") { var match=/\$\.parseJSON\('\{"fl":([\s\S]*?),"th":/.exec(script); if(match) json=match[1].trim(); }
        else { var basic=/\$\.parseJSON\('([\s\S]*?)'\);/.exec(script); if(basic) json=basic[1].trim(); }
    }
    if(json) {
        var images=JSON.parse(json), loadDir=ngInput(doc.body,"load_dir"), loadId=ngInput(doc.body,"load_id"), server=ngInput(doc.body,"load_server");
        var cover=ngImage(first(doc.body,CONFIG.variant==="to" ? "#cover img" : ".cover img"),doc.url);
        var host=server ? "i"+server+"."+CONFIG.baseUrl.replace(/^https:\/\//,"") : (cover || "").replace(/^https:\/\//,"").split("/")[0];
        if(!host || !loadDir || !loadId) throw new Error("Gallery image path fields absent");
        return Object.keys(images).map(function(key) { var ext={p:"png",b:"bmp",g:"gif",w:"webp"}[String(images[key]).split(",")[0]] || "jpg"; return {url:"https://"+host+"/"+loadDir+"/"+loadId+"/"+key+"."+ext}; });
    }
    var selector=CONFIG.variant==="to" ? "#thumbnail-container .thumb-container" : ".gallery_thumb";
    var pages=nodes(doc.body,selector+" a img").map(function(row) { return ngImage(row,doc.url); }).filter(function(image) { return !!image; });
    var total=CONFIG.variant==="to" ? Number(ngInfo(ngDetailRoot(doc).html,"Pages").join("")) : Number(ngInput(doc.body,"load_pages"));
    if(total>pages.length) {
        var args={u_id:ngInput(doc.body,"gallery_id"),g_id:ngInput(doc.body,"load_id"),img_dir:ngInput(doc.body,"load_dir"),visible_pages:pages.length,total_pages:total,type:2};
        var token=first(doc.body,"[name=csrf-token]").attrs.content, serverNo=ngInput(doc.body,"load_server");
        if(token) args._token=token;
        if(serverNo) args.server=serverNo;
        var response=miyomi.request(CONFIG.baseUrl+"/inc/thumbs_loader.php","POST",{"Content-Type":"application/x-www-form-urlencoded","X-Requested-With":"XMLHttpRequest"},Object.keys(args).map(function(key) { return encodeURIComponent(key)+"="+encodeURIComponent(args[key]); }).join("&"));
        if(!response.ok) throw new Error(response.error || "Gallery load-more failed");
        pages=pages.concat(nodes(response.body,"a img").map(function(row) { return ngImage(row,doc.url); }));
        if(pages.length<total) throw new Error("Incomplete gallery thumbnails; image-page fallback requires review");
    }
    if(!pages.length) throw new Error("Gallery reader images absent");
    return pages.map(function(image) { return {url:image.replace(/t\.(\w+)$/,".$1")}; });
}
