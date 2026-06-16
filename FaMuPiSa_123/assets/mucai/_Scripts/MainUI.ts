import { _decorator, Camera, Animation, EventTouch, Input, Label, Node, Sprite, tween, Tween, UITransform, Vec2, Vec3, view, Widget, SpriteFrame, AudioSource } from 'cc';
import { UIBase } from './UIBase';
import { MainCamera } from '../script/MainCamera';
import { AnalyticsManager } from './AnalyticsManager';
import { SuperHTML } from './SuperHTML';
import { Multilingual } from './teShu/Multilingual';
import { Loading } from './teShu/Loading';
import { VirtualJoystick } from '../script/VirtualJoystick';
import { PlayerController } from '../script/PlayerController';
import { configPZ } from './teShu/configPZ';

const { ccclass, property } = _decorator;

@ccclass('MainUI')
export class MainUI extends UIBase {
    // 新增静态实例引用
    public static inst: MainUI;
    // 绑定UI节点（需在编辑器中关联）
    moveHit: Node = null!;  // 摇杆提示节点
    //movePanel: Node = null!;  // 摇杆面板节点

    private noTouchTime: number = 0;  // 无触摸计时
    private isTouching: boolean = false;  // 当前是否在触摸

    isGameOver: boolean;
    isAudioPlaying: boolean = false;
    private playerController: PlayerController | null = null;
    private virtualJoystick: VirtualJoystick | null = null;

    @property(AudioSource)
    public mainAudio: AudioSource;

    // @property([SpriteFrame])
    // public spriteList: SpriteFrame[] = [];

    @property([Sprite])
    public logoSprites: Sprite[] = [];

    protected onLoad(): void {
        super.onLoad();
        // 初始化静态实例（防止重复创建）
        if (MainUI.inst) {
            console.error("MainUI实例已存在，请勿重复创建");
            this.destroy();
            return;
        }

        MainUI.inst = this;
        this.moveHit = this.getNode("moveHit");  // 获取摇杆提示节点

        AnalyticsManager.instance.onInitPlayable();

        //this.movePanel = this.getNode("movePanel");  // 获取摇杆面板节点

        // 获取脚本实例
        // this.joystick = this.movePanel.getComponent(Joystick)!;
        // 初始化状态
        this.moveHit.active = false;
        //this.movePanel.active = false;
        // 注册全局触摸事件
        this.node.on(Input.EventType.TOUCH_START, this.onTouchStart, this);
        this.node.on(Input.EventType.TOUCH_MOVE, this.onTouchMove, this);
        this.node.on(Input.EventType.TOUCH_END, this.onTouchEnd, this);
        this.node.on(Input.EventType.TOUCH_CANCEL, this.onTouchEnd, this);

        this.freshLange();

        // @ts-ignore
        if (window.super_html_channel && window.super_html_channel != "applovin")
            this.mainAudio.play();
    }

    freshLange() {
        let btnString = "Play Now";

        if (configPZ.lang == "ko")
            this.currentLanguage = "ko";
        else if (configPZ.lang == "vi")
            this.currentLanguage = "vi";
        else if (configPZ.lang == "ru")
            this.currentLanguage = "ru";

        switch (this.currentLanguage) {
            //法语
            case 'fr': {
                btnString = "Jouer Maintenant";  // 更新按钮显示
                break;
            }
            //德语
            case 'de': {
                btnString = "Spiele Jetzt";  // 更新按钮显示
                break;
            }
            //繁体中文
            case 'zh-tw': {
                btnString = "開始遊戲";  // 更新按钮显示
                break;
            }
            //日语
            case 'ja': {
                btnString = "ゲームを始める";  // 更新按钮显示
                break;
            }
            //简体中文
            // case 'zh': {
            //     btnString = "开始游戏";  // 更新按钮显示
            //     break;
            // }
            //俄语
            case 'ru': {
                btnString = "Начать игру";
                break;
            }
            //阿拉伯语
            case 'ar': {
                btnString = "ابدأ اللعبة";
                break;
            }
            //韩语
            case 'ko': {
                btnString = "게임 시작";
                break;
            }
            //西班牙语
            case 'es': {
                btnString = "Jugar Ahora";
                break;
            }
            //越南 vn
            case 'vi': {
                btnString = "Chơi ngay";
                break;
            }
        }

        let btnString1 = "DRAG TO MOVE";
        // this.currentLanguage = 'ja'
        switch (this.currentLanguage) {
            case 'zh-tw': {
                btnString1 = "拖動以移動";  // 更新按钮显示
                break;
            }
            case 'ja': {
                btnString1 = "ドラッグして移動";  // 更新按钮显示
                break;
            }
            case 'zh': {
                btnString1 = "拖拽移动";  // 更新按钮显示
                break;
            }
            case 'ru': {
                btnString1 = "Перетащите, чтобы переместиться";
                break;
            }
            case 'ko': {
                btnString1 = "드래그하여 이동";
                break;
            }
            case 'ar': {
                btnString1 = "اسحب للتحريك";
                break;
            }
            case 'es': {
                btnString1 = "Arrastra para mover";
                break;
            }
            case 'fr': {
                btnString1 = "Glisser pour déplacer";
                break;
            }
            case 'de': {
                btnString1 = "Ziehen zum Bewegen";
                break;
            }
            case 'vi': {
                btnString1 = "Kéo để di chuyển";
                break;
            }
        }

        this.setLabel("LabelGo", btnString);
        this.setLabel("LabelWin", btnString);

        this.setLabel("DragTip", btnString1);

        if (this.currentLanguage == 'ko') {
            Multilingual.changeLogo("ko", this.logoSprites[0]);
            Multilingual.changeLogo("ko", this.logoSprites[1]);
        } else if (this.currentLanguage == 'zh-tw') {
            Multilingual.changeLogo("zh-TW", this.logoSprites[0]);
            Multilingual.changeLogo("zh-TW", this.logoSprites[1]);
        }

        if (configPZ.lang == "ru") {
            Multilingual.changeLogo("ru", this.logoSprites[0]);
            Multilingual.changeLogo("ru", this.logoSprites[1]);
        }
    }


    // 隐藏移动相关UI
    public hideMoveUI() {
        this.moveHit.active = false;
        //this.movePanel.active = false;
        // this.numberShow.active = false;
    }

    // 显示移动相关UI
    public showMoveUI() {
        this.moveHit.active = true;

    }

    // 新增：更新进度条位置的方法
    updateProgressCirclePos(triggerNode: Node) {
        // 1. 获取触发节点的世界坐标
        const worldPos = triggerNode.worldPosition;

        // 2. 世界坐标 → 屏幕坐标（使用主相机）
        const screenPos = new Vec3();
        const camera = MainCamera.inst.curCamera!;
        camera.worldToScreen(worldPos, screenPos);

        // 3. 屏幕坐标 → UI节点本地坐标（使用MainUI的UITransform）
        const screenWorldPos = this.canvas.cameraComponent.screenToWorld(screenPos);
        // const uiTransform = MainUI.inst.node.getComponent(UITransform)!;
        // const localPos = uiTransform.convertToNodeSpaceAR(screenPos);

        // 4. 设置进度条位置
        // MainUI.inst.progressCircle.setWorldPosition(screenWorldPos);
    }

    start() {
        this.lockPlayerMovement();
        this.delayInitialCameraProjection(3, 0.8, () => {
            this.unlockPlayerMovement();
        });
        //this.playerCtrl = PlayerController.inst;
        // this.setLabel("LabelMoney", this.money.toString());  // 更新UI显示
        this.regClick("btnWin", () => {  // 注册开始按钮点击事件
            this.goUrl();
        });
        this.regClick("btnGo", () => {  // 注册开始按钮点击事件
            this.goUrl();
        });

        //诙谐BGM
        //VoiceMgr.inst.playMusic("诙谐BGM")
        this.setResizeCallback((width, height) => {  // 注册窗口大小变化回调
            // 重新计算并更新进度条位置（如果需要）
            if (this.LANDSCAPE) {
                this.getNode("moveHit").getComponent(Widget).horizontalCenter = width / 12;  // 重置水平居中
            } else {
                this.getNode("moveHit").getComponent(Widget).horizontalCenter = 0;  // 重置水平居中
            }
        });

        AnalyticsManager.instance.onLoaded();
        AnalyticsManager.instance.onDisplay();

        Loading.hide();
    }

    private lockPlayerMovement() {
        this.playerController = PlayerController.instance;
        this.virtualJoystick = this.getNode("JoystickContainer")?.getComponent(VirtualJoystick) ?? null;

        if (this.virtualJoystick) {
            this.virtualJoystick.close = true;
            this.virtualJoystick.reset();
        }

        if (this.playerController) {
            this.playerController.enabled = false;
            this.playerController.playIdle();
        }
    }

    private unlockPlayerMovement() {
        if (this.virtualJoystick) {
            this.virtualJoystick.close = false;
        }

        if (this.playerController) {
            this.playerController.enabled = true;
        }
    }

    goUrl() {
        AnalyticsManager.instance.onInstall();
        SuperHTML.download();
    }

    update(deltaTime: number) {
        if (MainUI.inst.isGameOver) return;  // 暂停状态下不处理

        // 新增：ViewCar状态间隔加钱逻辑
        // if (GameFlowManager.inst.currentState === GameState.ViewCar) {
        //     this.viewCarTimer += deltaTime;
        //     if (this.viewCarTimer >= this.viewCarInterval) {
        //         this.viewCarTimer = 0;  // 重置计时器
        //         this.addViewCarMoney();  // 执行加钱逻辑
        //     }
        // }

        if (!this.isTouching) {
            // ViewCar状态下禁止处理触摸
            //if (GameFlowManager.inst.currentState === GameState.ViewCar) return;

            this.noTouchTime += deltaTime;
            // 3秒无触摸显示提示
            if (this.noTouchTime >= 3) {
                this.moveHit.active = true; // ViewCar状态下禁止处理触摸
            }
        }
        // 新增：如果场景管理器存在且目标节点有效，更新数字位置
        // if (SceneManager.inst && SceneManager.inst.nodenumberPos) {
        //     this.updateNumberShowPosition();
        // }
    }

    // 触摸开始处理
    private onTouchStart(event: EventTouch) {
        // this.addViewCarMoney();

        if (!this.isAudioPlaying) {
            this.isAudioPlaying = true;
            if (!this.mainAudio.playing) {
                this.mainAudio.play();
            }

            // AnalyticsManager.instance.onLevelStart();
        }

        if (MainUI.inst.isGameOver) return;  // 暂停状态下不处理
        // ViewCar状态下禁止处理触摸
        //if (GameFlowManager.inst.currentState === GameState.ViewCar) return;

        this.isTouching = true;
        this.noTouchTime = 0;  // 重置计时
        // 隐藏提示，显示摇杆
        this.moveHit.active = false;
        //this.movePanel.active = true;
        // 传递初始触摸位置给摇杆（可选）
        const touchPos = event.getLocation();
        //this.joystick.onTouchStart(touchPos);

        // 1. 屏幕坐标 → UI相机世界坐标
        const worldPos = new Vec3();
        this.canvas.cameraComponent.screenToWorld(new Vec3(touchPos.x, touchPos.y, 0), worldPos);

        // 2. 世界坐标 → 当前UI节点本地坐标
        const uiTransform = this.node.getComponent(UITransform)!;
        const localPos = uiTransform.convertToNodeSpaceAR(worldPos);

        // 设置摇杆位置
        //this.movePanel.setPosition(localPos);
    }

    // 触摸移动处理
    private onTouchMove(event: EventTouch) {
        if (MainUI.inst.isGameOver) return;  // 暂停状态下不处理
        // ViewCar状态下禁止处理触摸
        //if (GameFlowManager.inst.currentState === GameState.ViewCar) return;

        const touchPos = event.getLocation();
        const worldPos = this.canvas.cameraComponent.screenToWorld(new Vec3(touchPos.x, touchPos.y, 0))
    }

    // 触摸结束处理
    private onTouchEnd(event: EventTouch) {
        this.isTouching = false;
    }

    protected onDestroy(): void {
        // 移除事件监听
        this.node.off(Input.EventType.TOUCH_START, this.onTouchStart, this);
        this.node.off(Input.EventType.TOUCH_MOVE, this.onTouchMove, this);
        this.node.off(Input.EventType.TOUCH_END, this.onTouchEnd, this);
        this.node.off(Input.EventType.TOUCH_CANCEL, this.onTouchEnd, this);
    }
}


