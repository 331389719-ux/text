import { Component, _decorator, Node, tween, Vec3, instantiate, Prefab, Enum, ParticleSystem, AudioSource, director, Animation, BoxCollider, Event, EventHandler, Button } from "cc";

const { ccclass, property } = _decorator;

/**
 * 完成动作类型
 */
export enum CompleteActionType {
    SCALE_DISAPPEAR = 0,        // 缩放消失
    GENERATE_NEW_OBJECT = 1,    // 生成新物体
    PLAY_ANIMATION = 2,         // 播放动画
    PLAY_PARTICLE = 3,          // 播放粒子效果
    PLAY_SOUND = 4,             // 播放音效
    SCALE_AND_GENERATE = 5,     // 缩放消失并生成新物体
    CUSTOM_CALLBACK = 6,        // 自定义回调
    SCALE_AND_ACTIVE_NEXT = 7,  // 缩放消失并激活下一个节点
    SCALE_AND_UNLOCK_MULTIPLE = 8, // 缩放消失并解锁多个节点
}

/**
 * 生成方式
 */
export enum GenerateMode {
    REPLACE = 0,               // 替换当前节点
    SPAWN_AT_POSITION = 1,     // 在指定位置生成
    SPAWN_NEARBY = 2           // 在附近随机位置生成
}

@ccclass('UnlockNodeInfo')
export class UnlockNodeInfo
{
    @property({type: Number, tooltip: "延迟时间（秒）" })
    public delay: number = 0;
    @property({ type: Node, tooltip: "要解锁的节点" })
    public node: Node = null!;
    @property({type: Number, tooltip: "缩放比例" })
    public scale: number = 1;
    @property({type: Number, tooltip: "缩放持续时间（秒）" })
    public duration: number = 0.3;

    @property
    public isScale:boolean = true;
}
/**
 * 消耗完成处理器
 * 当资源消耗完成时执行各种动作
 */
@ccclass('ConsumerCompelete')
export class ConsumerCompelete extends Component {
    
    // 基础配置
    @property({ type: [Enum(CompleteActionType)], tooltip: "完成时执行的动作类型（可多选）" })
    public actionTypes: CompleteActionType[] = [CompleteActionType.SCALE_DISAPPEAR];
    
    @property({ tooltip: "动作执行延迟时间（秒）" })
    public actionDelay: number = 0;
    
    @property({ tooltip: "是否启用调试日志" })
    public enableDebugLog: boolean = true;
    
    // 缩放消失配置
    @property({ tooltip: "缩放消失持续时间（秒）", visible: true
        // function() { 
        // return this.actionTypes.includes(CompleteActionType.SCALE_DISAPPEAR) || 
        //        this.actionTypes.includes(CompleteActionType.SCALE_AND_GENERATE ||
        //        this.actionTypes.includes(CompleteActionType.SCALE_AND_UNLOCK_MULTIPLE) ||
        //        this.actionTypes.includes(CompleteActionType.SCALE_AND_ACTIVE_NEXT)
        //        ); 
        //    }
    })
    public scaleDisappearDuration: number = 0.5;
    
    @property({ tooltip: "缩放消失的缓动类型", visible: function() { 
        return this.actionTypes.includes(CompleteActionType.SCALE_DISAPPEAR) || 
               this.actionTypes.includes(CompleteActionType.SCALE_AND_GENERATE); 
    }})
    public scaleDisappearEasing: string = "backIn";
    
    // @property({ tooltip: "缩放消失后是否销毁节点", visible: function() { 
    //     return this.actionTypes.includes(CompleteActionType.SCALE_DISAPPEAR) || 
    //            this.actionTypes.includes(CompleteActionType.SCALE_AND_GENERATE); 
    // }})
    @property
    public destroyAfterScale: boolean = true;


    // 缩放消失后激活下一个节点配置
    @property({ type: Node, tooltip: "缩放消失后激活的下一个节点", visible: function() { 
        return this.actionTypes.includes(CompleteActionType.SCALE_AND_ACTIVE_NEXT); 
    }})
    public nextNode: Node = null!;

    @property({ type: [UnlockNodeInfo], tooltip: "缩放消失后解锁的多个节点", visible: function() { 
        return this.actionTypes.includes(CompleteActionType.SCALE_AND_UNLOCK_MULTIPLE); 
    }})
    public unlockNodeInfos: UnlockNodeInfo[] = [];

    
    // 生成新物体配置
    @property({ type: Prefab, tooltip: "要生成的新物体预制体", visible: function() { 
        return this.actionTypes.includes(CompleteActionType.GENERATE_NEW_OBJECT) || 
               this.actionTypes.includes(CompleteActionType.SCALE_AND_GENERATE); 
    }})
    public newObjectPrefab: Prefab = null!;
    
    @property({ type: Enum(GenerateMode), tooltip: "生成方式", visible: function() { 
        return this.actionTypes.includes(CompleteActionType.GENERATE_NEW_OBJECT) || 
               this.actionTypes.includes(CompleteActionType.SCALE_AND_GENERATE); 
    }})
    public generateMode: GenerateMode = GenerateMode.REPLACE;
    
    @property({ type: Node, tooltip: "生成位置节点（SPAWN_AT_POSITION模式）", visible: function() { 
        return (this.actionTypes.includes(CompleteActionType.GENERATE_NEW_OBJECT) || 
                this.actionTypes.includes(CompleteActionType.SCALE_AND_GENERATE)) && 
               this.generateMode === GenerateMode.SPAWN_AT_POSITION; 
    }})
    public spawnPositionNode: Node = null!;
    
    @property({ tooltip: "附近生成的随机范围", visible: function() { 
        return (this.actionTypes.includes(CompleteActionType.GENERATE_NEW_OBJECT) || 
                this.actionTypes.includes(CompleteActionType.SCALE_AND_GENERATE)) && 
               this.generateMode === GenerateMode.SPAWN_NEARBY; 
    }})
    public nearbySpawnRange: number = 2.0;
    
    @property({ tooltip: "新物体生成动画持续时间（秒）", visible: function() { 
        return this.actionTypes.includes(CompleteActionType.GENERATE_NEW_OBJECT) || 
               this.actionTypes.includes(CompleteActionType.SCALE_AND_GENERATE); 
    }})
    public generateAnimationDuration: number = 0.8;
    
    @property({ tooltip: "新物体生成动画类型", visible: function() { 
        return this.actionTypes.includes(CompleteActionType.GENERATE_NEW_OBJECT) || 
               this.actionTypes.includes(CompleteActionType.SCALE_AND_GENERATE); 
    }})
    public generateAnimationEasing: string = "backOut";
    
    // 动画配置
    @property({ type: Animation, tooltip: "要播放的动画组件", visible: function() { 
        return this.actionTypes.includes(CompleteActionType.PLAY_ANIMATION); 
    }})
    public animationComponent: Animation = null!;
    
    @property({ tooltip: "要播放的动画名称", visible: function() { 
        return this.actionTypes.includes(CompleteActionType.PLAY_ANIMATION); 
    }})
    public animationName: string = "";
    
    // 粒子效果配置
    @property({ type: ParticleSystem, tooltip: "要播放的粒子系统", visible: function() { 
        return this.actionTypes.includes(CompleteActionType.PLAY_PARTICLE); 
    }})
    public particleSystem: ParticleSystem = null!;
    
    @property({ type: Prefab, tooltip: "粒子效果预制体（如果没有设置粒子系统）", visible: function() { 
        return this.actionTypes.includes(CompleteActionType.PLAY_PARTICLE); 
    }})
    public particlePrefab: Prefab = null!;
    
    @property({ tooltip: "粒子效果播放时长（秒）", visible: function() { 
        return this.actionTypes.includes(CompleteActionType.PLAY_PARTICLE); 
    }})
    public particleDuration: number = 2.0;
    
    // 音效配置
    @property({ type: AudioSource, tooltip: "音频源组件", visible: function() { 
        return this.actionTypes.includes(CompleteActionType.PLAY_SOUND); 
    }})
    public audioSource: AudioSource = null!;
    
    @property({ tooltip: "是否循环播放音效", visible: function() { 
        return this.actionTypes.includes(CompleteActionType.PLAY_SOUND); 
    }})
    public loopSound: boolean = false;

    @property({ type: [EventHandler], tooltip: "完成回调"})
    public onCompleteCallback: EventHandler[] = [];
    
    // 私有变量
    private _isCompleted: boolean = false;
    private _generatedObjects: Node[] = [];
    private _customCallback: (() => void) | null = null;
    
    protected onLoad(): void {
        this.log("消耗完成处理器初始化");
    }
    
    /**
     * 执行完成动作
     */
    public executeCompleteActions(): void {
        if (this._isCompleted) {
            this.log("已经执行过完成动作，跳过");
            return;
        }
        
        this._isCompleted = true;
        this.log("开始执行完成动作");
        
        if (this.actionDelay > 0) {
            this.scheduleOnce(() => {
                this.performActions();
            }, this.actionDelay);
        } else {
            this.performActions();
        }
    }
    
    /**
     * 执行所有配置的动作
     */
    private performActions(): void {
        for (const actionType of this.actionTypes) {
            switch (actionType) {
                case CompleteActionType.SCALE_DISAPPEAR:
                    this.performScaleDisappear();
                    break;
                case CompleteActionType.GENERATE_NEW_OBJECT:
                    this.performGenerateNewObject();
                    break;
                case CompleteActionType.PLAY_ANIMATION:
                    this.performPlayAnimation();
                    break;
                case CompleteActionType.PLAY_PARTICLE:
                    this.performPlayParticle();
                    break;
                case CompleteActionType.PLAY_SOUND:
                    this.performPlaySound();
                    break;
                case CompleteActionType.SCALE_AND_GENERATE:
                    this.performScaleAndGenerate();
                    break;
                case CompleteActionType.CUSTOM_CALLBACK:
                    this.performCustomCallback();
                    break;
                case CompleteActionType.SCALE_AND_ACTIVE_NEXT:
                    this.performScaleAndActiveNext();
                    break;
                case CompleteActionType.SCALE_AND_UNLOCK_MULTIPLE:
                    this.performScaleAndUnlockMultiple();
                    break;
            }
        }
    }
    
    /**
     * 执行缩放消失
     */
    private performScaleDisappear(): void {
        this.log("执行缩放消失动作");
        
        tween(this.node)
            .to(this.scaleDisappearDuration, { scale: Vec3.ZERO }, { easing: "quadIn" })
            .call(() => {
                this.log("缩放消失完成");
                if (this.destroyAfterScale) {
                    this.node.destroy();
                }
            })
            .start();
    }
    
    /**
     * 执行生成新物体
     */
    private performGenerateNewObject(): void {
        if (!this.newObjectPrefab) {
            this.log("未设置新物体预制体，跳过生成");
            return;
        }
        
        this.log("执行生成新物体动作");
        
        const newObject = instantiate(this.newObjectPrefab);
        const spawnPosition = this.getSpawnPosition();
        
        // 设置生成位置和父节点
        switch (this.generateMode) {
            case GenerateMode.REPLACE:
                newObject.setParent(this.node.parent);
                newObject.setPosition(this.node.getPosition());
                break;
            case GenerateMode.SPAWN_AT_POSITION:
            case GenerateMode.SPAWN_NEARBY:
                newObject.setParent(this.node.parent || director.getScene());
                newObject.setPosition(spawnPosition);
                break;
        }
        
        // 播放生成动画
        this.playGenerateAnimation(newObject);
        
        this._generatedObjects.push(newObject);
        this.log(`生成新物体: ${newObject.name}`);
    }
    
    /**
     * 执行缩放消失并生成新物体
     */
    private performScaleAndGenerate(): void {
        this.log("执行缩放消失并生成新物体动作");
        
        // 先执行缩放消失
        tween(this.node)
            .to(this.scaleDisappearDuration, { scale: Vec3.ZERO }, { easing: "quadIn" })
            .call(() => {
                this.log("缩放消失完成，开始生成新物体");
                this.performGenerateNewObject();
                
                if (this.destroyAfterScale) {
                    this.node.destroy();
                }
            })
            .start();
    }
    
    /**
     * 执行播放动画
     */
    private performPlayAnimation(): void {
        if (!this.animationComponent || !this.animationName) {
            this.log("未正确配置动画组件或动画名称，跳过播放动画");
            return;
        }
        
        this.log(`播放动画: ${this.animationName}`);
        this.animationComponent.play(this.animationName);
    }
    
    /**
     * 执行播放粒子效果
     */
    private performPlayParticle(): void {
        if (this.particleSystem) {
            this.log("播放粒子系统");
            this.particleSystem.play();
            
            // 设置自动停止
            if (this.particleDuration > 0) {
                this.scheduleOnce(() => {
                    this.particleSystem.stop();
                }, this.particleDuration);
            }
        } else if (this.particlePrefab) {
            this.log("实例化粒子效果预制体");
            const particleNode = instantiate(this.particlePrefab);
            particleNode.setParent(this.node.parent || director.getScene());
            particleNode.setPosition(this.node.getPosition());
            
            const particleComp = particleNode.getComponent(ParticleSystem);
            if (particleComp) {
                particleComp.play();
            }
            
            // 自动清理
            if (this.particleDuration > 0) {
                this.scheduleOnce(() => {
                    particleNode.destroy();
                }, this.particleDuration);
            }
        } else {
            this.log("未配置粒子系统或粒子预制体，跳过播放粒子效果");
        }
    }
    
    /**
     * 执行播放音效
     */
    private performPlaySound(): void {
        if (!this.audioSource) {
            this.log("未配置音频源，跳过播放音效");
            return;
        }
        
        this.log("播放音效");
        this.audioSource.loop = this.loopSound;
        this.audioSource.play();
    }
    
    /** */
    private performScaleAndActiveNext(): void {
        this.log("执行缩放消失并激活下一个节点动作");
        this.performScaleDisappear();

        if (this.nextNode && this.nextNode.isValid) {

            // this.nextNode.setScale(0, 0, 0);
            // this.nextNode.active = true;

            tween(this.nextNode)
            .delay(this.scaleDisappearDuration)
            .call(() => {
                this.nextNode.active = true;
                
                this.onCompleteCallback.forEach(callback => {
                    callback.emit([this.node]);
                });
            })
            .start();
            // .to(this.scaleDisappearDuration, { scale: Vec3.ONE }, { easing: "quadIn" })
            // .start();
        }
    }

    /**
     * 执行缩放消失并解锁多个节点
     */
    private performScaleAndUnlockMultiple(): void {
        this.log("执行缩放消失并解锁多个节点动作");
        this.performScaleDisappear();

        if(this.onCompleteCallback && this.onCompleteCallback.length > 0)
            this.onCompleteCallback.forEach(callback => {
                callback.emit([this.node]);
            });

        if(this.unlockNodeInfos.length <= 0) return;

        var totalDelay = 0;
        for(const unlockNodeInfo of this.unlockNodeInfos){
            if(unlockNodeInfo.node && unlockNodeInfo.node.isValid){

                totalDelay += unlockNodeInfo.delay;
                const delay = totalDelay;

                if(unlockNodeInfo.isScale)
                    unlockNodeInfo.node.setScale(0.01, 0.01, 0.01);
                
                tween(unlockNodeInfo.node)
                .delay(delay)
                .call(() => {
                    unlockNodeInfo.node.active = true;
                })
                .to(unlockNodeInfo.duration, { scale: new Vec3(unlockNodeInfo.scale, unlockNodeInfo.scale, unlockNodeInfo.scale) }, { easing: "quadIn" })
                .call(() => {
                    var collider = unlockNodeInfo.node.getComponent(BoxCollider);
                    if(collider){
                        var size = collider.size.clone();
                        size.z += 0.001;
                        collider.size = size;
                    }
                })
                .start();
            }
        }

        
    }
    
    /**
     * 执行自定义回调
     */
    private performCustomCallback(): void {

        if(this.onCompleteCallback && this.onCompleteCallback.length > 0)
            this.onCompleteCallback.forEach(callback => {
                callback.emit([this.node]);
            });
    }
    
    /**
     * 获取生成位置
     */
    private getSpawnPosition(): Vec3 {
        switch (this.generateMode) {
            case GenerateMode.REPLACE:
                return this.node.getPosition();
            case GenerateMode.SPAWN_AT_POSITION:
                return this.spawnPositionNode ? this.spawnPositionNode.getPosition() : this.node.getPosition();
            case GenerateMode.SPAWN_NEARBY:
                const basePos = this.node.getPosition();
                const randomX = (Math.random() - 0.5) * 2 * this.nearbySpawnRange;
                const randomZ = (Math.random() - 0.5) * 2 * this.nearbySpawnRange;
                return new Vec3(basePos.x + randomX, basePos.y, basePos.z + randomZ);
            default:
                return this.node.getPosition();
        }
    }
    
    /**
     * 播放生成动画
     */
    private playGenerateAnimation(newObject: Node): void {
        // 从小到大的缩放动画
        newObject.setScale(Vec3.ZERO);
        
        tween(newObject)
            .to(this.generateAnimationDuration, { scale: Vec3.ONE }, { easing: "quadOut" })
            .call(() => {
                this.log(`新物体生成动画完成: ${newObject.name}`);
            })
            .start();
    }
    
    /**
     * 设置自定义回调函数
     */
    public setCustomCallback(callback: () => void): void {
        this._customCallback = callback;
    }
    
    /**
     * 重置状态（可以重新执行完成动作）
     */
    public reset(): void {
        this._isCompleted = false;
        this.log("重置完成状态");
    }
    
    /**
     * 手动触发特定动作
     */
    public triggerAction(actionType: CompleteActionType): void {
        this.log(`手动触发动作: ${CompleteActionType[actionType]}`);
        
        switch (actionType) {
            case CompleteActionType.SCALE_DISAPPEAR:
                this.performScaleDisappear();
                break;
            case CompleteActionType.GENERATE_NEW_OBJECT:
                this.performGenerateNewObject();
                break;
            case CompleteActionType.PLAY_ANIMATION:
                this.performPlayAnimation();
                break;
            case CompleteActionType.PLAY_PARTICLE:
                this.performPlayParticle();
                break;
            case CompleteActionType.PLAY_SOUND:
                this.performPlaySound();
                break;
            case CompleteActionType.SCALE_AND_GENERATE:
                this.performScaleAndGenerate();
                break;
            case CompleteActionType.CUSTOM_CALLBACK:
                this.performCustomCallback();
                break;
        }
    }
    
    /**
     * 停止所有动画和效果
     */
    public stopAllEffects(): void {
        // 停止所有缩放动画
        tween(this.node).stop();
        
        // 停止粒子效果
        if (this.particleSystem) {
            this.particleSystem.stop();
        }
        
        // 停止音效
        if (this.audioSource) {
            this.audioSource.stop();
        }
        
        // 停止动画
        if (this.animationComponent) {
            this.animationComponent.stop();
        }
        
        // 停止生成物体的动画
        for (const obj of this._generatedObjects) {
            if (obj && obj.isValid) {
                tween(obj).stop();
            }
        }
        
        this.log("停止所有效果");
    }
    
    /**
     * 清理生成的物体
     */
    public cleanupGeneratedObjects(): void {
        for (const obj of this._generatedObjects) {
            if (obj && obj.isValid) {
                obj.destroy();
            }
        }
        this._generatedObjects = [];
        this.log("清理所有生成的物体");
    }
    
    /**
     * 获取状态信息
     */
    public getStatus(): {
        isCompleted: boolean;
        generatedObjectsCount: number;
        configuredActions: string[];
    } {
        return {
            isCompleted: this._isCompleted,
            generatedObjectsCount: this._generatedObjects.length,
            configuredActions: this.actionTypes.map(type => CompleteActionType[type])
        };
    }
    
    /**
     * 日志输出
     */
    private log(message: string): void {
        if (this.enableDebugLog) {
            console.log(`[ConsumerCompelete] ${message}`);
        }
    }
    
    protected onDestroy(): void {
        this.stopAllEffects();
        this._customCallback = null;
        this._generatedObjects = [];
        this.log("消耗完成处理器已销毁");
    }
}
