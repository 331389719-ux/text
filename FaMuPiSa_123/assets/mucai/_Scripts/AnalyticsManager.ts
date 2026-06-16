
import { _decorator } from 'cc';
const { ccclass } = _decorator;

export type InstallType = 'None' | 'Auto' | 'Induce' | 'Global';

interface PlayableAnalytics {
    onInitPlayable(): void;
    onLoaded(): void;
    onDisplay(): void;
    onShowEndCard(): void;
    onRetry(): void;
    onInstall(type: InstallType): void;
    onCompleted(): void;
    trackCustomEvent(eventName: string, params?: Record<string, unknown> & { progress?: number }): void;
}

declare global {
    interface Window {
        playableAnalytics?: PlayableAnalytics;
    }
}

@ccclass('AnalyticsManager')
export class AnalyticsManager {
    private static _instance: AnalyticsManager | null = null;

    public static get instance(): AnalyticsManager {
        if (!this._instance) {
            this._instance = new AnalyticsManager();
        }
        return this._instance;
    }

    /**
     * 初始化时 - 可玩广告启动时触发
     */
    public onInitPlayable() {
        if (window.playableAnalytics) {
            window.playableAnalytics.onInitPlayable();
            console.log("[Analytics] onInitPlayable");
        } else {
            console.warn("[Analytics] window.playableAnalytics not found");
        }
    }

    /**
     * 资源就绪 - 可玩广告资源加载完成时触发
     */
    public onLoaded() {
        if (window.playableAnalytics) {
            window.playableAnalytics.onLoaded();
            console.log("[Analytics] onLoaded");
        }
    }

    /**
     * 首次曝光 - 可玩广告开始显示时触发
     */
    public onDisplay() {
        if (window.playableAnalytics) {
            window.playableAnalytics.onDisplay();
            console.log("[Analytics] onDisplay");
        }
    }

    /**
     * 结算 - 可玩广告显示结束画面时触发
     */
    public onShowEndCard() {
        if (window.playableAnalytics) {
            window.playableAnalytics.onShowEndCard();
            console.log("[Analytics] onShowEndCard");
        }
    }

    /**
     * 重玩 - 用户点击重试时触发
     */
    public onRetry() {
        if (window.playableAnalytics) {
            window.playableAnalytics.onRetry();
            console.log("[Analytics] onRetry");
        }
    }

    /**
     * 安装触发 - 用户触发安装操作时触发
     * @param type 安装来源类型
     */
    public onInstall(type: InstallType = 'Global') {
        if (window.playableAnalytics) {
            window.playableAnalytics.onInstall(type);
            console.log(`[Analytics] onInstall(${type})`);

            this.onCTAClicked();
        }
    }

    /**
     * 体验结束 - 用户完成整个可试玩广告体验时触发
     */
    public onCompleted() {
        if (window.playableAnalytics) {
            window.playableAnalytics.onCompleted();
            console.log("[Analytics] onCompleted");
        }
    }

    /**
     * 自定义事件
     * @param eventName 事件名称
     * @param params 事件参数
     */
    public trackCustomEvent(eventName: string, params?: Record<string, unknown> & { progress?: number }) {
        if (window.playableAnalytics) {
            window.playableAnalytics.trackCustomEvent(eventName, params);
            console.log(`[Analytics] trackCustomEvent: ${eventName}, params: ${JSON.stringify(params)}`);
        }
        else {
            console.warn("[Analytics] window.playableAnalytics not found, event: ", eventName, " params: ", JSON.stringify(params));
        }
    }

    // --- 快捷方法 ---

    public onLevelStart() {
        this.trackCustomEvent('challenge_progress', { progress: 0 });
    }

    public onLevelProgress(percentage: number) {
        if (percentage === 25 || percentage === 50 || percentage === 75) {
            this.trackCustomEvent('challenge_progress', { progress: percentage });
        }
    }

    public onlevelProgress25() {
        this.trackCustomEvent('challenge_progress', { progress: 25 });
    }

    public onLevelProgress50() {
        this.trackCustomEvent('challenge_progress', { progress: 50 });
    }

    public onLevelProgress75() {
        this.trackCustomEvent('challenge_progress', { progress: 75 });
    }

    public onLevelComplete() {
        this.trackCustomEvent('challenge_progress', { progress: 100 });
    }

    public onLevelFailed() {
        this.trackCustomEvent('challenge_progress', { progress: -1 });
    }

    public onCTAClicked() {
        this.trackCustomEvent('cta_clicked');
    }

}
