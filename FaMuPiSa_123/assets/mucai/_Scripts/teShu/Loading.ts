import { EDITOR } from "cc/env";
import { LogoData } from "./LogoData";
import { configPZ } from "./configPZ";

export class Loading {

    // 自定义 Div覆盖层
    private static backgroundDiv: HTMLDivElement;

    static getCurLanguage() {
        let curLanguage = configPZ.lang;
        if(curLanguage == 'en'){
            const browserLang = navigator.language || navigator.languages?.[0] || "en";
			const primaryLang = browserLang.split("-")[0].toLowerCase();
			if (browserLang.includes("zh-TW") || browserLang.includes("zh-HK")) {
				curLanguage = "zh-TW";
			} else {
				curLanguage = primaryLang;
			}
        }
        return curLanguage;
    }

    private static create() {
        const gameContainer = document.getElementById("Cocos3dGameContainer");
        const gameCanvas = document.getElementById("GameCanvas");
        if (gameContainer && gameCanvas) {
            this.backgroundDiv = document.createElement("div");
            this.backgroundDiv.style.position = "absolute";
            this.backgroundDiv.style.top = "0";
            this.backgroundDiv.style.left = "0";
            this.backgroundDiv.style.width = "100%";
            this.backgroundDiv.style.height = "100%";
            this.backgroundDiv.style.backgroundColor = "#000000";
            // 确保背景在cocos画布节点层的上面，cocos画布层默认为-1
            this.backgroundDiv.style.zIndex = "0";
            // 确保容器是相对定位的，以便背景能够覆盖整个容器
            gameContainer.style.position = "relative";
            // 将背景插入到 canvas 之前
            gameContainer.insertBefore(this.backgroundDiv, gameCanvas);

            const logoImg = document.createElement("img");
            logoImg.src = LogoData[this.getCurLanguage()] || LogoData["en"];
            logoImg.style.position = "absolute";
            logoImg.style.top = "calc(50% - 40px)";
            logoImg.style.left = "50%";
            // 横竖居中
            logoImg.style.transform = "translate(-50%, -50%)";
            // 限制最大宽度
            logoImg.style.width = '80%';
            logoImg.style.maxWidth = "280px";
            // 确保 logo 在背景层的前面
            logoImg.style.zIndex = "2";
            this.backgroundDiv.appendChild(logoImg);
        }
    }

    public static show() {
        this.create();
        this.hideProgressBar();
        if(configPZ.progressBar){
            this.showJindutiao()
        }
    }

    // 隐藏进度条
    public static hideProgressBar() {
        const splashElement = document.getElementById("splash");
        if (splashElement) {
            splashElement.style.display = "none";
        }
    }

    //自定义进度条
    public static showJindutiao(){
        if (!Loading.backgroundDiv || !Loading.backgroundDiv.isConnected) {
            Loading.create();
        }

        const backgroundDiv = Loading.backgroundDiv;
        if (!backgroundDiv) {
            return;
        }

        const loadingState = Loading as typeof Loading & {
            _progressObserver?: MutationObserver;
            _progressRaf?: number;
            _actualProgress?: number;
        };

        if (loadingState._progressObserver) {
            loadingState._progressObserver.disconnect();
            loadingState._progressObserver = undefined;
        }

        if (loadingState._progressRaf) {
            cancelAnimationFrame(loadingState._progressRaf);
            loadingState._progressRaf = undefined;
        }

        const existWrapper = backgroundDiv.querySelector<HTMLDivElement>("[data-loading-progress='wrapper']");
        if (existWrapper) {
            existWrapper.remove();
        }

        const wrapper = document.createElement("div");
        wrapper.dataset.loadingProgress = "wrapper";
        wrapper.style.position = "absolute";
        wrapper.style.left = "50%";
        wrapper.style.top = "calc(50% + 80px)";
        wrapper.style.transform = "translateX(-50%)";
        wrapper.style.display = "flex";
        wrapper.style.flexDirection = "column";
        wrapper.style.alignItems = "center";
        wrapper.style.width = "70%";
        wrapper.style.maxWidth = "320px";
        wrapper.style.zIndex = "3";
        wrapper.style.pointerEvents = "none";

        const trackBox = document.createElement("div");
        trackBox.style.position = "relative";
        trackBox.style.width = "100%";
        trackBox.style.paddingTop = "20px";

        const track = document.createElement("div");
        track.style.width = "100%";
        track.style.height = "10px";
        track.style.background = "rgba(255,255,255,0.18)";
        track.style.borderRadius = "999px";
        track.style.overflow = "hidden";
        track.style.boxShadow = "0 0 0 1px rgba(255,255,255,0.08) inset";

        const fill = document.createElement("div");
        fill.style.width = "0%";
        fill.style.height = "100%";
        fill.style.borderRadius = "999px";
        fill.style.background = "linear-gradient(90deg, #f7d56b 0%, #f2b84b 100%)";
        fill.style.willChange = "width";
        track.appendChild(fill);

        trackBox.appendChild(track);
        wrapper.appendChild(trackBox);
        backgroundDiv.appendChild(wrapper);

        const clampRatio = (ratio: number) => {
            return Math.max(0, Math.min(1, Number.isFinite(ratio) ? ratio : 0));
        };

        const updateProgress = (ratio: number) => {
            const nextRatio = clampRatio(ratio);
            let textLeft = `${nextRatio * 100}%`;
            let textTransform = "translateX(-50%)";

            if (nextRatio <= 0.1) {
                textLeft = "0%";
                textTransform = "translateX(0)";
            } else if (nextRatio >= 0.96) {
                textLeft = "100%";
                textTransform = "translateX(-100%)";
            }
            fill.style.width = `${(nextRatio * 100).toFixed(2)}%`;
        };

        const syncFromSplash = () => {
            const progressSpan = document.querySelector<HTMLElement>("#splash .progress-bar span, #splash .progress-bar > span");
            if (!progressSpan) {
                return;
            }

            const widthText = progressSpan.style.width || "";
            const match = widthText.match(/([\d.]+)\s*%/);
            const progressValue = match ? parseFloat(match[1]) : parseFloat(widthText);
            if (!Number.isNaN(progressValue)) {
                loadingState._actualProgress = Math.max(loadingState._actualProgress ?? 0, clampRatio(progressValue / 100));
            }
        };

        const cleanup = () => {
            if (loadingState._progressObserver) {
                loadingState._progressObserver.disconnect();
                loadingState._progressObserver = undefined;
            }

            if (loadingState._progressRaf) {
                cancelAnimationFrame(loadingState._progressRaf);
                loadingState._progressRaf = undefined;
            }
        };

        loadingState._actualProgress = 0;
        const quickStartTime = performance.now();
        const quickDuration = 300;

        updateProgress(0);
        syncFromSplash();

        const splashElement = document.getElementById("splash");
        loadingState._progressObserver = new MutationObserver(() => {
            syncFromSplash();
        });

        if (splashElement) {
            loadingState._progressObserver.observe(splashElement, {
                attributes: true,
                attributeFilter: ["style"],
                childList: true,
                subtree: true,
            });
        }

        const tick = () => {
            if (!wrapper.isConnected || !backgroundDiv.isConnected || backgroundDiv.style.display === "none") {
                cleanup();
                return;
            }

            syncFromSplash();
            const actualProgress = loadingState._actualProgress ?? 0;

            if (actualProgress >= 1) {
                updateProgress(1);
                cleanup();
                return;
            }

            const elapsed = performance.now() - quickStartTime;
            const t = Math.min(1, elapsed / quickDuration);
            const rapidProgress = 0.99 * (1 - Math.pow(1 - t, 3));
            updateProgress(Math.max(rapidProgress, actualProgress));
            loadingState._progressRaf = requestAnimationFrame(tick);
        };

        loadingState._progressRaf = requestAnimationFrame(tick);
    }

    // 隐藏背景
    public static hide() {
        if (this.backgroundDiv) {
            this.backgroundDiv.style.display = "none";
        }
    }

}

if (!EDITOR) {
    Loading.show();
    // hideProgressBar();
}
