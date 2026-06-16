import { _decorator,ImageAsset, Node, Sprite, SpriteFrame } from 'cc';
const { ccclass, property } = _decorator;
import { LogoData } from './LogoData';
export class Multilingual{

    /** 多语言logo */
    public static changeLogo(curLanguage_,Sprite_: Sprite) {
        const img = new Image();
        img.crossOrigin = "anonymous";  // 如果 Base64 來自其他域，可加這行防跨域
        img.onload = () => {
            // 步驟1: 創建 ImageAsset
            const imageAsset = new ImageAsset(img);
            // 步驟2: 推薦快捷方式（3.8 官方支援） SpriteFrame
            const spriteFrame = SpriteFrame.createWithImage(imageAsset);
            // 賦值
            Sprite_!.spriteFrame = spriteFrame;
            console.log('Base64 → SpriteFrame 賦值成功');
        };
        img.onerror = (err) => {
            console.error('Base64 載入失敗:', err);
        };
        img.src = LogoData[curLanguage_] || LogoData["en"];
    }

}


