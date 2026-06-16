import { Component, _decorator, Node, Label, tween, Vec3, director, Enum, Sprite, ProgressBar, Collider, ITriggerEvent, MeshRenderer, Vec4, AudioSource, Texture2D } from "cc";
import { ConsumerCompelete } from "../ConsumerCompelete";
import { GAME_EVENT, GameManager } from "../GameManager";
import { StoragePoint } from "./StoragePoint";
import { ResourceType } from '../ResourceManager/ResourceType';


const { ccclass, property } = _decorator;

/**
 * 消耗动画类型
 */
export enum ConsumeAnimationType {
    NONE = 0,        // 无动画，直接移动到目标位置消失
    LINEAR = 1,      // 直线移动
    ARC = 2,         // 抛物线移动
    SCALE_FADE = 3,  // 缩放淡出
    SPIRAL = 4       // 螺旋移动
}

/**
 * 进度更新方式
 */
export enum ProgressUpdateMode {
    INCREMENT = 0,   // 增量模式（每消耗一个资源+1）
    PERCENTAGE = 1,  // 百分比模式（根据消耗数量/目标数量计算百分比）
    CUSTOM = 2       // 自定义模式（通过回调函数计算）
}

/**
 * 触发模式
 */
export enum TriggerMode {
    AUTO = 0,        // 自动开始（原来的模式）
    TRIGGER_ZONE = 1, // 触发区域模式
    MANUAL = 2       // 完全手动模式
}

/**
 * 资源消耗器
 * 从目标ResourceStorage中取出资源，播放动画移动到目标位置，然后消失
 * 同时更新目标位置的Label和进度条
 * 支持触发区域检测，只有当目标进入区域时才开始消耗
 */
@ccclass('ResourceComsumer')
export class ResourceComsumer extends Component {
    
    @property({ type: StoragePoint, tooltip: "资源来源存储" })
    public sourceStorage: StoragePoint = null!;
    
    @property({ type: Node, tooltip: "资源移动的目标位置" })
    public targetNode: Node = null!;

    @property({ type: Texture2D, tooltip: "用于替换 DiTie2/ShangCeng/TuBiao 材质纹理" })
    public texture: Texture2D | null = null;
    
    // @property({ type: Label, tooltip: "显示消耗数量的标签" })
    public countLabel: Label = null!;
    
    // @property({ type: MeshRenderer, tooltip: "进度条填充节点" })
    public meshRenderer: MeshRenderer = null!;

    // @property({ type: AudioSource, tooltip: "音频源组件" })
    public audioSource: AudioSource = null!;
    
    // 触发配置
    @property({ type: Enum(TriggerMode), tooltip: "触发模式" })
    public triggerMode: TriggerMode = TriggerMode.TRIGGER_ZONE;
    
    @property({ type: Collider, tooltip: "消耗区域触发器", visible: function() { return this.triggerMode === TriggerMode.TRIGGER_ZONE; } })
    public consumeZoneTrigger: Collider = null!;

    // @property({ type: [Node], tooltip: "触发区域激活节点" })
    public triggerActiveNodes: Node[] = [];
    
    @property({ tooltip: "目标对象名称（用于识别进入区域的对象）", visible: function() { return this.triggerMode === TriggerMode.TRIGGER_ZONE; } })
    public targetObjectName: string = "Player";
    
    @property({ tooltip: "离开区域后是否立即停止消耗", visible: function() { return this.triggerMode === TriggerMode.TRIGGER_ZONE; } })
    public stopOnExit: boolean = true;
    
    @property({ tooltip: "离开区域后的延迟停止时间（秒）", visible: function() { return this.triggerMode === TriggerMode.TRIGGER_ZONE && !this.stopOnExit; } })
    public stopDelay: number = 2.0;
    
    // 消耗配置
    @property({ type: Enum(ResourceType), tooltip: "指定消耗的资源类型（NONE表示消耗任意类型）" })
    public targetResourceType: ResourceType = ResourceType.MONEY;
    
    @property({ tooltip: "消耗间隔时间（秒）" })
    public consumeInterval: number = 0.5;
    
    //@property({ tooltip: "每次消耗的数量" })
    public consumeAmount: number = 1;
    
    @property({ tooltip: "目标消耗总数（用于进度计算）" })
    public targetConsumeCount: number = 10;
    
    @property({ tooltip: "是否自动开始消耗（仅在AUTO模式下有效）", visible: function() { return this.triggerMode === TriggerMode.AUTO; } })
    public autoStart: boolean = false;
    
    // 动画配置
    @property({ type: Enum(ConsumeAnimationType), tooltip: "消耗动画类型" })
    public animationType: ConsumeAnimationType = ConsumeAnimationType.LINEAR;
    
    @property({ tooltip: "动画持续时间（秒）" })
    public animationDuration: number = 0.8;
    
    @property({ tooltip: "抛物线动画的顶点高度", visible: function() { return this.animationType === ConsumeAnimationType.ARC; } })
    public arcHeight: number = 2.0;
    
    @property({ tooltip: "螺旋动画的旋转圈数", visible: function() { return this.animationType === ConsumeAnimationType.SPIRAL; } })
    public spiralRotations: number = 2;
    
    // 进度配置
    @property({ type: Enum(ProgressUpdateMode), tooltip: "进度更新模式" })
    public progressMode: ProgressUpdateMode = ProgressUpdateMode.INCREMENT;
    
    @property({ tooltip: "进度条最大值", visible: function() { return this.progressMode === ProgressUpdateMode.PERCENTAGE; } })
    public maxProgress: number = 1.0;
    
    @property({ tooltip: "是否启用调试日志" })
    public enableDebugLog: boolean = true;
    
    // 私有变量
    private _isConsuming: boolean = false;
    private _consumeTimer: number = 0;

    public _totalConsumed: number = 0;
    private _actualConsumed: number = 0;

    public _compeleted: boolean = false;
    
    // 触发相关变量
    private _isTargetInZone: boolean = false;
    private _entitiesInZone: Set<Node> = new Set();
    private _iconMeshRenderer: MeshRenderer | null = null;

    private _tilingOffset: Vec4 = new Vec4(1, 1, 0, 0);

    // 自定义进度计算回调
    private _customProgressCallback: ((consumedCount: number, totalTarget: number) => number) | null = null;
    
    protected onLoad(): void {
        this.initializeProgress();
    }
    
    protected start(): void {
        this.setupTrigger();
        if (this.triggerMode === TriggerMode.AUTO && this.autoStart) {
            this.startConsuming();
        }
        this.log("资源消耗器初始化完成");
    }
    
    /**
     * 设置触发器
     */
    private setupTrigger(): void {
        if (this.triggerMode !== TriggerMode.TRIGGER_ZONE) {
            return;
        }
        
        if (!this.consumeZoneTrigger) {
            this.consumeZoneTrigger = this.getComponent(Collider);
        }
        
        if (this.consumeZoneTrigger) {
            this.consumeZoneTrigger.on('onTriggerEnter', this.onTriggerEnter, this);
            this.consumeZoneTrigger.on('onTriggerExit', this.onTriggerExit, this);
            //this.log("消耗区域触发器设置完成");
        } else {
            console.error("[ResourceComsumer] 触发区域模式下未找到触发器组件！");
        }

        if(this.triggerActiveNodes.length > 0) {
            for(let node of this.triggerActiveNodes) {
                node.active = false;
            }
        }
    }
    
    /**
     * 触发器进入事件
     */
    private onTriggerEnter(event: ITriggerEvent): void {
        const otherNode = event.otherCollider.node;
        this._entitiesInZone.add(otherNode);
        
        // 检查是否是目标对象
        if (this.isTargetObject(otherNode)) {
            this._isTargetInZone = true;
            this.log(`目标对象进入消耗区域: ${otherNode.name}`);

            if(this.triggerActiveNodes.length > 0) {
                for(let node of this.triggerActiveNodes) {
                    node.active = true;
                }
            }
            
            // 自动开始消耗
            if (!this._isConsuming) {
                this.startConsuming();
            }
        }
    }
    
    /**
     * 触发器退出事件
     */
    private onTriggerExit(event: ITriggerEvent): void {
        const otherNode = event.otherCollider.node;
        this._entitiesInZone.delete(otherNode);
        
        // 检查是否是目标对象
        if (this.isTargetObject(otherNode)) {
            this._isTargetInZone = false;
            this.log(`目标对象离开消耗区域: ${otherNode.name}`);

            if(this.triggerActiveNodes.length > 0) {
                for(let node of this.triggerActiveNodes) {
                    node.active = false;
                }
            }
            
            // 处理停止逻辑
            if (this.stopOnExit) {
                this.stopConsuming();
            } else {
            }
        }
    }
    
    /**
     * 检查是否是目标对象
     */
    private isTargetObject(node: Node): boolean {
        // 按名称检查
        if (this.targetObjectName && node.name === this.targetObjectName) {
            return true;
        }
        
        return false;
    }
    
    /**
     * 初始化进度显示
     */
    private initializeProgress(): void {

        this.countLabel = this.node.getChildByPath('DiTie2/ShuZi').getComponent(Label);
        this.meshRenderer = this.node.getChildByPath('DiTie2/DiTieFill/tubiao/tubiao_03_gongren001').getComponent(MeshRenderer);
        this.triggerActiveNodes = [this.node.getChildByPath('DiTie2/XiaCeng/DiBan2')];
        this._iconMeshRenderer = this.node.getChildByPath('DiTie2/ShangCeng/TuBiao')?.getComponent(MeshRenderer) ?? null;

        this.audioSource = this.node.getComponent(AudioSource);
        this.applyIconTexture();

        this._totalConsumed = 0;
        this._actualConsumed = 0;
        this.updateUI();
    }

    private applyIconTexture(): void {
        if (!this.texture || !this._iconMeshRenderer) {
            return;
        }

        const matInstance = this._iconMeshRenderer.getMaterialInstance(0);
        if (!matInstance) {
            return;
        }

        matInstance.setProperty('mainTexture', this.texture, 0);
        matInstance.setProperty('emissiveMap', this.texture, 0);
    }
    
    /**
     * 开始消耗资源
     */
    public startConsuming(): void {
        // 检查触发模式
        if (this.triggerMode === TriggerMode.TRIGGER_ZONE && !this._isTargetInZone) {
            this.log("触发区域模式下目标不在区域内，无法开始消耗");
            return;
        }
        
        if (this._isConsuming) {
            this.log("已经在消耗中，无需重复开始");
            return;
        }
        
        this._isConsuming = true;
        this._consumeTimer = 0;
        this.log("开始消耗资源");
    }
    
    /**
     * 停止消耗资源
     */
    public stopConsuming(): void {
        this._isConsuming = false;
        this.log("停止消耗资源");
    }
    
    /**
     * 重置消耗进度
     */
    public resetProgress(): void {
        this._totalConsumed = 0;
        this._actualConsumed = 0;
        this.updateUI();
        this._isConsuming = false;
        this._compeleted = false;

        this.log("重置消耗进度");
    }
    
    /**
     * 每帧更新
     */
    protected update(deltaTime: number): void {
        // 检查是否应该继续消耗
        if (!this.shouldContinueConsuming()) {
            return;
        }
        
        this._consumeTimer += deltaTime;
        
        if (this._consumeTimer >= this.consumeInterval) {
            this._consumeTimer = 0;
            this.tryConsumeResource();
        }
    }
    
    /**
     * 检查是否应该继续消耗
     */
    private shouldContinueConsuming(): boolean {
        if (!this._isConsuming) {
            return false;
        }
        
        // 触发区域模式下检查目标是否在区域内
        if (this.triggerMode === TriggerMode.TRIGGER_ZONE && !this._isTargetInZone){//} && !this._waitingForStop) {
            this.stopConsuming();
            return false;
        }
        
        return true;
    }
    
    /**
     * 尝试消耗资源
     */
    private tryConsumeResource(): void {
        if (!this.canConsume()) {
            return;
        }

        // const resourceNode = this.getResourceFromStorage();
        // if (resourceNode)
        // {
            // var scene = director.getScene();
            // resourceNode.setParent(scene, true);
            if(this.audioSource) {
                this.audioSource.playOneShot(this.audioSource.clip, 0.5);
            }

            this.sourceStorage.removeResourceWithAnimation(this.targetNode.worldPosition, 'parabola', () => {
                this._totalConsumed += this.consumeAmount;
                GameManager.inst.consumeCoin(this.consumeAmount);
                this.completeConsume();
            // });
            }, this.arcHeight);

            this._actualConsumed += this.consumeAmount;
            // this.sourceStorage.(resourceNode, this.node.worldPosition, Vec3.ZERO, () => {
        // }
    }
    
    /**
     * 检查是否可以消耗
     */
    private canConsume(): boolean {
        if (!this.sourceStorage || this.sourceStorage.amount <= 0) {
            return false;
        }
        
        // 检查是否达到目标消耗数量
        if (this._actualConsumed >= this.targetConsumeCount) {
            this.log("已达到目标消耗数量");
            this.getComponent(Collider).enabled = false;
            this.stopConsuming();
            return false;
        }
        
        return true;
    }
    
    /**
     * 从存储中获取资源
     */
    private getResourceFromStorage(): Node | null {
        if (!this.sourceStorage) {
            return null;
        }
        
        // 如果指定了资源类型，需要检查（这里简化处理，实际可能需要更复杂的类型匹配）
        const resourceNode = this.sourceStorage.removeResource();
        
        // if (resourceNode && this.targetResourceType !== ResourceType.NONE) {
        //     // 可以在这里添加资源类型检查逻辑
        //     // const resourceObject = resourceNode.getComponent(ResourceObject);
        //     // if (resourceObject && resourceObject.type !== this.targetResourceType) {
        //     //     // 类型不匹配，放回存储
        //     //     this.sourceStorage.addResource(resourceNode);
        //     //     return null;
        //     // }
        // }
        
        return resourceNode;
    }
    
    /**
     * 完成消耗
     */
    private completeConsume(): void {
        // 销毁资源节点
        // PoolManager.inst.put(node);
        
        // 更新进度
        this.updateProgress();
        this.updateUI();
        
        this.log(`消耗了一个资源，总计: ${this._totalConsumed}/${this.targetConsumeCount}`);
        
        // 检查是否完成所有消耗
        if (this._totalConsumed >= this.targetConsumeCount && !this._compeleted) {
            this._compeleted = true;
            this.onConsumeComplete();
        }
    }
    
    /**
     * 更新进度值
     */
    private updateProgress(): void {
        // switch (this.progressMode) {
        //     case ProgressUpdateMode.INCREMENT:
        //         this._progressValue = this._totalConsumed;
        //         break;
        //     case ProgressUpdateMode.PERCENTAGE:
        //         this._progressValue = Math.min(this._totalConsumed / this.targetConsumeCount, 1.0);
        //         break;
        //     case ProgressUpdateMode.CUSTOM:
        //         if (this._customProgressCallback) {
        //             this._progressValue = this._customProgressCallback(this._totalConsumed, this.targetConsumeCount);
        //         } else {
        //             this._progressValue = this._totalConsumed / this.targetConsumeCount;
        //         }
        //         break;
        // }
    }
    
    /**
     * 更新UI显示
     */
    private updateUI(): void {
        // 更新计数标签
        if (this.countLabel) {
            this.countLabel.string = `${this.targetConsumeCount - this._totalConsumed}`;
        }
        
        if(this.meshRenderer){
            this._tilingOffset.w = 0.5 * (this._totalConsumed / this.targetConsumeCount);
            this.meshRenderer.materials[0].setProperty('tilingOffset', this._tilingOffset, 0);
        }
    }
    
    /**
     * 消耗完成回调
     */
    private onConsumeComplete(): void {
        this.stopConsuming();
        this.log("所有资源消耗完成！");
        
        // 调用ConsumerCompelete组件
        const completeHandler = this.getComponent(ConsumerCompelete) || this.node.getComponent(ConsumerCompelete);
        if (completeHandler && typeof completeHandler.executeCompleteActions === 'function') {
            completeHandler.executeCompleteActions();
        }
        
        //触发其他完成事件或回调
        director.emit(GAME_EVENT.CONSUME_COMPLETE, this.node);
    }
    
    /**
     * 日志输出
     */
    private log(message: string): void {
        if (this.enableDebugLog) {
            console.log(`[ResourceComsumer] ${message}`);
        }
    }
    
    protected onDestroy(): void {
        this.stopConsuming();
        this._customProgressCallback = null;
        this._entitiesInZone.clear();
        
        // 清理触发器事件
        if (this.consumeZoneTrigger) {
            this.consumeZoneTrigger.off('onTriggerEnter', this.onTriggerEnter, this);
            this.consumeZoneTrigger.off('onTriggerExit', this.onTriggerExit, this);
        }
        
        this.log("资源消耗器已销毁");
    }

    public resetResourceComsumer(): void {
        this.resetProgress();
        this.getComponent(Collider).enabled = false;
        this.scheduleOnce(() => {
            this.getComponent(Collider).enabled = true;
        }, 1);
    }
}
