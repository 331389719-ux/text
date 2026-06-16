import super_html_playable from "./super_html_playable";

declare var window: any;
declare var mraid: any;

const appstore = "https://apps.apple.com/vn/app/id6756411412";
const google_play = "https://play.google.com/store/apps/details?id=com.googleplay.ts.vn";

export class SuperHTML {
    static init() {
        console.log("SuperHTML init");
        super_html_playable.set_google_play_url(google_play);
        super_html_playable.set_app_store_url(appstore);
    }

    static game_end() {
        super_html_playable.game_end();
    }

    static download() {
        super_html_playable.download();
    }

    static playAudio() {
        if (window.super_html_channel && window.super_html_channel == "applovin") return false;
        return true;
    }
}

SuperHTML.init();