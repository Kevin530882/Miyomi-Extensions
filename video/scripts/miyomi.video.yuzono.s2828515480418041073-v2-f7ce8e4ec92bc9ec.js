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

var CONFIG = {"baseUrl":"https://moviesmod.free","language":"en","variant":null};
/* SPDX-License-Identifier: Apache-2.0
 * Adapted from pinned Yuzono MoviesMod.kt and DriveLinkResolver.kt.
 * Public form/meta redirects and direct CDN/HLS only. No Google Drive API,
 * worker probing, media-byte downloads, Telegram/ZIP or protected fallback.
 */
function mmHeader(headers,key) { var names=Object.keys(headers || {}); for(var i=0;i<names.length;i++) if(names[i].toLowerCase()===key.toLowerCase()) return headers[names[i]]; return null; }
function mmOrigin(url) { return /^https:\/\/[^/]+/.exec(url)[0]; }
function mmParam(url,key) { var match=new RegExp("[?&]"+key+"=([^&#]*)").exec(url); return match ? decodeURIComponent(match[1].replace(/\+/g," ")) : null; }
function mmRequest(url,method,headers,body) {
    var current=url, requestHeaders=headers || {}, requestMethod=method || "GET", requestBody=body || null;
    for(var hop=0;hop<7;hop++) {
        if(/^https:\/\/(?:[^/]*\.)?(?:googleusercontent\.com|googlevideo\.com|drive\.google\.com|docs\.google\.com)(?:\/|$)/.test(current)) throw new Error("Google Drive-hosted paths are excluded from this port");
        var cooldown=miyomi.getPref("moviesmod.retryAfter:"+mmOrigin(current));
        if (typeof cooldown==="number" && cooldown>Date.now()) throw new Error("Movies Mod is rate limited. Try again in "+Math.ceil((cooldown-Date.now())/1000)+" seconds.");
        var response=miyomi.requestNoRedirect(current,requestMethod,requestHeaders,requestBody), location=mmHeader(response.headers,"Location");
        if (response.status===429) {
            var retry=mmHeader(response.headers,"Retry-After"), seconds=retry && /^\d+$/.test(retry) ? Number(retry) : retry ? (Date.parse(retry)-Date.now())/1000 : 60;
            if (!isFinite(seconds)) seconds=60;
            seconds=Math.max(1,seconds);
            miyomi.setPref("moviesmod.retryAfter:"+mmOrigin(current),Date.now()+seconds*1000);
            throw new Error("Movies Mod is rate limited. Try again in "+Math.ceil(seconds)+" seconds.");
        }
        if (response.status>=300 && response.status<400 && location) {
            var next=absolute(current,location);
            if (mmOrigin(current)!==mmOrigin(next)) { requestHeaders=Object.assign({},requestHeaders); delete requestHeaders.Cookie; delete requestHeaders.Authorization; }
            if(response.status===303 || ((response.status===301 || response.status===302) && requestMethod==="POST")) { requestMethod="GET"; requestBody=null; }
            current=next; continue;
        }
        if(!response.ok) throw new Error(response.error || "Movies Mod HTTP "+response.status);
        return {body:response.body,url:response.finalUrl || current};
    }
    throw new Error("Movies Mod redirect limit exceeded");
}
function mmBase() {
    if(typeof miyomi.getCapabilities!=="function" || miyomi.getCapabilities().indexOf("manualRedirects")<0) throw new Error("Update Miyomi: Movies Mod requires manualRedirects support");
    var saved=miyomi.getPref("moviesmod.currentBase");
    if(saved && saved.at>Date.now()-3600000 && /^https:\/\/[^/]+$/.test(saved.url)) return saved.url;
    var target=CONFIG.baseUrl;
    try { var listing=mmRequest("https://mmodlist.org/?type=hollywood"), match=/url=(https?:\/\/[^"'\s>]+)/i.exec(listing.body); if(match && /^https:\/\//.test(match[1])) target=match[1].replace(/[/.]+$/,""); } catch(e) {}
    var probe=mmRequest(target+"/","HEAD"), base=mmOrigin(probe.url);
    miyomi.setPref("moviesmod.currentBase",{url:base,at:Date.now()}); return base;
}
function mmDoc(url) {
    var target=absolute(mmBase()+"/",url), key="moviesmod.document:"+target, saved=miyomi.getPref(key);
    if (saved && saved.at>Date.now()-60000 && typeof saved.body==="string") return saved;
    var doc=mmRequest(target); doc.at=Date.now();
    if (doc.body.length<=262144) miyomi.setPref(key,doc);
    return doc;
}
function mmIdentity(url) { return url.replace(/^https:\/\/[^/]+/,""); }
function mmCatalogue(page,query) {
    var path=query===null ? "/page/"+page+"/" : "/search/"+encodeURIComponent(query.toLowerCase().replace(/ /g,"+"))+"/page/"+page;
    var doc=mmDoc(path);
    return {items:nodes(doc.body,"div#content_box div.post-cards > article").map(function(row) {
        var link=first(row.html,"a"), image=first(row.html,"div.featured-thumbnail > img"), cover=image.attrs["data-src"] || image.attrs.src;
        return {url:mmIdentity(absolute(doc.url,link.attrs.href)),title:(link.attrs.title || link.text).replace(/Download/g,"").trim(),coverUrl:cover ? absolute(doc.url,cover) : undefined};
    }),hasNextPage:nodes(doc.body,"#content_box > nav > div > a.next.page-numbers").length>0};
}
function getPopular(page) { return mmCatalogue(page,null); }
function getLatest(page) { throw new Error("Latest is unsupported by the pinned Movies Mod source"); }
function search(query,page) { return mmCatalogue(page,query); }
function getDetails(url) {
    var doc=mmDoc(url), title=first(doc.body,".entry-title").text.replace(/Download/ig,"").trim();
    if(!title) throw new Error("Movies Mod details absent");
    return {url:url,title:title,status:"unknown",author:first(doc.body,"div.imdbwp__footer > span").text,summary:first(doc.body,"div.imdbwp__teaser").text};
}
function getEpisodes(url) {
    var doc=mmDoc(url), rows=nodes(doc.body,"p:has(a.maxbutton-episode-links,a.maxbutton-download-links)");
    if(!rows.length) rows=nodes(doc.body,"p:has(a[class*=maxbutton])");
    if(!rows.length || rows.length>20) throw new Error("Movies Mod episode links absent or exceed bounded request budget");
    var series=first(rows[0].html,"a").text.toLowerCase()==="episode links", groups=[], byKey={};
    rows.forEach(function(row) {
        var previous=row.previousText || "", qualityMatch=/\d{3,4}p(?:\s+\w+)?/i.exec(previous), quality=qualityMatch ? qualityMatch[0] : "HD";
        var season=/[ .]?S(?:eason)?[ .]?(\d{1,2})[ .]?/i.exec(previous), movie=/^[^(]+\n?/i.exec(previous.replace("Download","").trim()), name=series ? season ? season[0] : "Season 1" : movie ? movie[0] : "Movie";
        var child=absolute(doc.url,first(row.html,"a[href]").attrs.href), encoded=mmParam(child,"url");
        if(encoded) child=miyomi.base64Decode(encoded.replace(/-/g,"+").replace(/_/g,"/"));
        var childDoc=mmRequest(child), links=nodes(childDoc.body,"div.timed-content-client_show_0_5_0 a");
        if(!links.length) links=nodes(childDoc.body,'a[href*="?sid="], a[href*="r?key="]');
        links.forEach(function(link,index) {
            var number=series ? parseInt(link.text.replace(/Episode/ig,"").trim(),10) || index+1 : 0, key=JSON.stringify([name,number]);
            if(!byKey[key]) { byKey[key]={name:name,number:number,urls:[]}; groups.push(byKey[key]); }
            byKey[key].urls.push({quality:series ? quality : (quality+" "+link.text).trim(),url:absolute(childDoc.url,link.attrs.href)});
        });
    });
    if(!groups.length) throw new Error("Movies Mod has no public episode links; ZIP-only packs unsupported");
    return groups.map(function(group,index) { return {url:JSON.stringify({urls:group.urls}),name:series ? group.name+" Ep "+group.number : group.name,number:series ? group.number : index+1}; }).reverse();
}
function mmRedirect(doc) {
    var refresh=first(doc.body,"meta[http-equiv=refresh]").attrs.content || "", target=/url\s*=\s*['"]?([^'"\s]+)/i.exec(refresh) || /location\.replace\(\s*['"]([^'"]+)['"]/.exec(doc.body);
    return target ? absolute(doc.url,target[1].replace(/\\\//g,"/")) : null;
}
function mmFile(url) {
    var doc=mmRequest(url);
    if(url.indexOf("?sid=")>=0) {
        var submitted=0;
        while(submitted<6) {
            var form=first(doc.body,"form[id^=lp-], form#landing");
            if(!form.attrs.action) break;
            var body=nodes(form.html,"input[name]").map(function(input) { return encodeURIComponent(input.attrs.name)+"="+encodeURIComponent(input.attrs.value || ""); }).join("&");
            doc=mmRequest(absolute(doc.url,form.attrs.action),"POST",{Referer:doc.url,"Content-Type":"application/x-www-form-urlencoded"},body); submitted++;
        }
        if(first(doc.body,"form[id^=lp-], form#landing").attrs.action) throw new Error("Movies Mod public form hop limit exceeded");
        var scripts=nodes(doc.body,"script"), go=null;
        scripts.some(function(script) {
            var match=/['"](https?:[^'"]*?[?&](?:lp_)?go=[^'"]+)['"]/.exec(script.html);
            if(!match) return false;
            var next=match[1].replace(/\\\//g,"/"), key=mmParam(next,"lp_go") || mmParam(next,"go");
            if(!key || !/^[A-Za-z0-9_-]+$/.test(key)) return false;
            var cookie=new RegExp("['\"]"+key+"['\"]\\s*,\\s*['\"]([^'\"]+)").exec(script.html);
            if(!cookie || /[;\r\n]/.test(cookie[1])) return false;
            go=mmRequest(next,"GET",{Referer:doc.url,Cookie:key+"="+cookie[1]},null); return true;
        });
        if(!go) throw new Error("Movies Mod public redirect/cookie data absent");
        var forwarded=mmRedirect(go); doc=forwarded ? mmRequest(forwarded) : go;
    }
    var target=/^https:\/\/[^/]+\/file\//.test(doc.url) ? doc.url : mmRedirect(doc);
    if(!target || !/^https:\/\/[^/]+\/file\//.test(target)) throw new Error("Movies Mod file-host page unresolved");
    return target===doc.url ? doc : mmRequest(target);
}
function mmStreams(doc,quality) {
    var streams=[];
    nodes(doc.body,"div.card-body a.btn").forEach(function(button) {
        var target=absolute(doc.url,button.attrs.href), resolution=/\d{3,4}p/i.exec(quality), label=resolution ? resolution[0].toLowerCase() : quality;
        if(target.indexOf("/wfile/")>=0 || /telegram|resume cloud/i.test(button.text)) return;
        if(/cdn\.video-gen\.xyz|video-seed\.dev|\.r2\.dev|instant\.video-gen/.test(target)) {
            var response=miyomi.requestNoRedirect(target,"HEAD",{},null), redirect=mmHeader(response.headers,"Location");
            if(redirect) { target=absolute(target,redirect); target=mmParam(target,"url") || target; }
        } else if(target.indexOf(".m3u8")<0) return;
        if(!/^https:\/\//.test(target)) throw new Error("Movies Mod direct stream must be HTTPS");
        if(/^https:\/\/(?:[^/]*\.)?(?:googleusercontent\.com|googlevideo\.com|drive\.google\.com|docs\.google\.com)(?:\/|$)/.test(target)) return;
        if(target.indexOf(".m3u8")>=0) {
            var manifest=requestText(target);
            if(!/^#EXTM3U/.test(manifest.body.trim())) return;
            target=manifest.url;
        }
        streams.push({url:target,label:button.text+" - "+label,quality:label});
    });
    return streams;
}
function getStreams(url) {
    if(typeof miyomi.getCapabilities!=="function" || miyomi.getCapabilities().indexOf("manualRedirects")<0) throw new Error("Update Miyomi: Movies Mod requires manualRedirects support");
    var data=JSON.parse(url), links=data.urls || [], failures=[];
    if(!links.length || links.length>20) throw new Error("Movies Mod native episode-link bundle invalid");
    links=links.slice().sort(function(a,b) { return Number(b.quality.indexOf("1080p")>=0)-Number(a.quality.indexOf("1080p")>=0); });
    for(var index=0;index<links.length;index++) {
        try { var streams=mmStreams(mmFile(links[index].url),links[index].quality); if(streams.length) return streams; }
        catch(e) { failures.push(e.message || String(e)); }
    }
    throw new Error("No supported public Movies Mod stream; worker/ZIP/Telegram paths unsupported. "+failures.join("; "));
}
