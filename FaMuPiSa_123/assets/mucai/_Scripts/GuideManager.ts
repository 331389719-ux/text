import { _decorator, Component, Node, Vec3, tween, sys } from 'cc';
import { CameraFollow } from '../script/CameraFollow';

const { ccclass, property } = _decorator;

/**
 * 引导步骤枚举
 */
export enum GuideStep {
    None = 0,
    PickupWood = 1,           // 第一次拿取木头 -> 镜头移动至去皮机
    OperatePeelingMachine = 2, // 第一次操作去皮机 -> 镜头移动至木头存储区
    PickupFromStorage = 3,     // 第一次从存储区拾取 -> 镜头移动至削板区
    Completed = 4              // 引导完成
}

/**
 * 引导管理器
 * 控制新手引导流程，包括镜头移动提示
 */
@ccclass('GuideManager')
export class GuideManager extends Component {

    private static _instance: GuideManager = null;
    public static get instance(): GuideManager {
        return this._instance;
    }

    @property({ type: CameraFollow, tooltip: "相机跟随组件" })
    public cameraFollow: CameraFollow = null;

    @property({ type: Node, tooltip: "去皮机节点" })
    public peelingMachineNode: Node = null;

    @property({ type: Node, tooltip: "木头存储区节点" })
    public woodStorageNode: Node = null;

    @property({ type: Node, tooltip: "削板机节点" })
    public chippingMachineNode: Node = null;

    @property({ tooltip: "镜头移动持续时间（秒）" })
    public cameraMoveTime: number = 1.0;

    @property({ tooltip: "镜头停留时间（秒）" })
    public cameraStayTime: number = 1.5;

    @property({ tooltip: "是否启用引导" })
    public enableGuide: boolean = true;

    // 当前引导步骤
    private _currentStep: GuideStep = GuideStep.PickupWood;
    
    // 是否正在执行引导动画
    private _isGuiding: boolean = false;
    
    // 原始相机跟随目标
    private _originalTarget: Node = null;

    // 存储键名
    private readonly STORAGE_KEY = "guide_step";

    protected onLoad(): void {
        GuideManager._instance = this;
        this.loadProgress();
    }

    protected onDestroy(): void {
        if (GuideManager._instance === this) {
            GuideManager._instance = null;
        }
    }

    /**
     * 加载引导进度
     */
    private loadProgress(): void {
        const savedStep = sys.localStorage.getItem(this.STORAGE_KEY);
        if (savedStep) {
            this._currentStep = parseInt(savedStep) as GuideStep;
        }
    }

    /**
     * 保存引导进度
     */
    private saveProgress(): void {
        sys.localStorage.setItem(this.STORAGE_KEY, this._currentStep.toString());
    }

    /**
     * 获取当前引导步骤
     */
    public get currentStep(): GuideStep {
        return this._currentStep;
    }

    /**
     * 是否正在引导中
     */
    public get isGuiding(): boolean {
        return this._isGuiding;
    }

    /**
     * 触发引导步骤1：第一次拿取木头
     */
    public onFirstPickupWood(): void {
        if (!this.enableGuide || this._currentStep !== GuideStep.PickupWood || this._isGuiding) return;
        
        console.log('[GuideManager] 触发引导：第一次拿取木头，镜头移动至去皮机');
        this.moveCameraTo(this.peelingMachineNode, () => {
            this._currentStep = GuideStep.OperatePeelingMachine;
            this.saveProgress();
        });
    }

    /**
     * 触发引导步骤2：第一次操作去皮机
     */
    public onFirstOperatePeelingMachine(): void {
        if (!this.enableGuide || this._currentStep !== GuideStep.OperatePeelingMachine || this._isGuiding) return;
        
        console.log('[GuideManager] 触发引导：第一次操作去皮机，镜头移动至木头存储区');
        this.moveCameraTo(this.woodStorageNode, () => {
            this._currentStep = GuideStep.PickupFromStorage;
            this.saveProgress();
        });
    }

    /**
     * 触发引导步骤3：第一次从存储区拾取
     */
    public onFirstPickupFromStorage(): void {
        if (!this.enableGuide || this._currentStep !== GuideStep.PickupFromStorage || this._isGuiding) return;
        
        console.log('[GuideManager] 触发引导：第一次从存储区拾取，镜头移动至削板区');
        this.moveCameraTo(this.chippingMachineNode, () => {
            this._currentStep = GuideStep.Completed;
            this.saveProgress();
            console.log('[GuideManager] 引导完成！');
        });
    }

    /**
     * 移动相机到目标节点
     * @param targetNode 目标节点
     * @param onComplete 完成回调
     */
    private moveCameraTo(targetNode: Node, onComplete?: () => void): void {
        if (!targetNode || !this.cameraFollow) {
            console.warn('[GuideManager] 目标节点或相机跟随组件未设置');
            onComplete?.();
            return;
        }

        this._isGuiding = true;
        
        // 保存原始目标
        this._originalTarget = this.cameraFollow.target;
        
        // 暂停跟随
        this.cameraFollow.enableFollow = false;
        
        // 计算目标相机位置
        const targetPos = targetNode.worldPosition.clone();
        const cameraTargetPos = new Vec3(
            targetPos.x + this.cameraFollow.offset.x,
            targetPos.y + this.cameraFollow.offset.y,
            targetPos.z + this.cameraFollow.offset.z
        );
        
        // 获取当前相机位置
        const cameraNode = this.cameraFollow.node;
        const startPos = cameraNode.worldPosition.clone();
        
        // 创建位置动画对象
        const posObj = { x: startPos.x, y: startPos.y, z: startPos.z };
        
        // 平滑移动相机到目标位置
        tween(posObj)
            .to(this.cameraMoveTime, { 
                x: cameraTargetPos.x, 
                y: cameraTargetPos.y, 
                z: cameraTargetPos.z 
            }, {
                easing: 'sineInOut',
                onUpdate: () => {
                    cameraNode.setWorldPosition(posObj.x, posObj.y, posObj.z);
                }
            })
            .delay(this.cameraStayTime)
            .call(() => {
                // 恢复相机跟随
                this.cameraFollow.enableFollow = true;
                this._isGuiding = false;
                onComplete?.();
            })
            .start();
    }

    /**
     * 重置引导进度（用于测试）
     */
    public resetProgress(): void {
        this._currentStep = GuideStep.PickupWood;
        this.saveProgress();
        console.log('[GuideManager] 引导进度已重置');
    }

    /**
     * 跳过引导
     */
    public skipGuide(): void {
        this._currentStep = GuideStep.Completed;
        this.saveProgress();
        console.log('[GuideManager] 引导已跳过');
    }
}
