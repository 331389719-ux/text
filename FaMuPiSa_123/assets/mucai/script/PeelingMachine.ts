import { _decorator, Component, Node, Prefab, instantiate, Vec3, tween, Collider, ITriggerEvent, AudioSource, AudioClip, RigidBody, BoxCollider, ParticleSystem, Tween, find } from 'cc';
import { Wood, WoodType } from './Wood';
import { StoragePoint } from '../_Scripts/Resource/StoragePoint';
import { GuideManager } from '../_Scripts/GuideManager';
import { ChippingMachine } from './ChippingMachine';
const { ccclass, property } = _decorator;

/**
 * 去皮机控制器
 * 自动从输入存储点获取原木进行加工，输出到输出存储点
 */
@ccclass('PeelingMachine')
export class PeelingMachine extends Component {

    @property({ type: Prefab, tooltip: "去皮木材预制体（加工产出）" })
    outputPrefab: Prefab = null;

    @property({ type: Node, tooltip: "加工区域起点 A（资源从存储点取出后先移动到这里）" })
    processPointA: Node = null;

    @property({ type: Node, tooltip: "加工区域终点 B（资源在 A→B 过程中被加工，到达后销毁并生成产出）" })
    processPointB: Node = null;

    @property({ type: Node, tooltip: "机器动画节点（播放工作动画）" })
    machineAnimNode: Node = null;

    @property({ type: [Node], tooltip: "轨道路径点（按顺序排列）" })
    conveyorWaypoints: Node[] = [];
    
    @property({ type: [Node], tooltip: "轨道路径点（按顺序排列）" })
    conveyorWaypoints1: Node[] = [];

    @property({ type: ChippingMachine, tooltip: "切片机" })
    chippingMachine: ChippingMachine = null;

    @property({ type: Node, tooltip: "产品堆放区域（轨道终点，无输出存储点时使用）" })
    outputStorage: Node = null;

    @property({ tooltip: "加工时间（秒）- A到B点的基础时间" })
    processingTime: number = 0.5;

    @property({ tooltip: "轨道运输速度（每秒移动距离）" })
    conveyorSpeed: number = 3;

    @property({ type: AudioClip, tooltip: "加工音效" })
    processSound: AudioClip = null;

    @property({ type: Node, tooltip: "输入检测区域（传送带投放区，需要 Collider + isTrigger）" })
    inputZone: Node = null;

    @property({ type: Node, tooltip: "输入存储点-手动（玩家投放）" })
    inputStoragePointNode: Node = null;

    @property({ type: Node, tooltip: "输出存储点-手动（玩家取走）" })
    outputStoragePointNode: Node = null;

    @property({ type: Node, tooltip: "输入存储点-传送带（升级后使用）" })
    conveyorInputStorageNode: Node = null;

    @property({ type: Node, tooltip: "输出存储点-传送带（升级后使用）" })
    conveyorOutputStorageNode: Node = null;

    @property({ type: Node, tooltip: "输出存储点-传送带（升级后使用）" })
    conveyorOutputStorageNode1: Node = null;

    @property({ tooltip: "自动从存储点获取资源的间隔（秒）" })
    autoFetchInterval: number = 1.0;

    @property({ type: ParticleSystem, tooltip: "效果粒子" })
    effectPs: ParticleSystem = null;

    @property({ type: ParticleSystem, tooltip: "效果粒子" })
    effectPs2: ParticleSystem = null;

    // 私有属性
    private _audioSource: AudioSource = null;
    private _outputCount: number = 0;
    private _inputQueue: Node[] = [];
    private _isAutoProcessing: boolean = false;
    private _inputStoragePoint: StoragePoint = null;
    private _outputStoragePoint: StoragePoint = null;
    private _conveyorInputStoragePoint: StoragePoint = null;
    private _conveyorOutputStoragePoint: StoragePoint = null;
    private _conveyorOutputStoragePoint1: StoragePoint = null;
    private _autoFetchTimer: number = 0;
    private _isAutoMode: boolean = false; // 是否传送带自动模式

    start() {
        // 设置输入区域碰撞检测（接收传送带木材）
        if (this.inputZone) {
            const inputCollider = this.inputZone.getComponent(Collider);
            if (inputCollider) {
                inputCollider.on('onTriggerEnter', this.onWoodEnterInput, this);
            }
        }

        // 获取输入存储点组件
        if (this.inputStoragePointNode) {
            this._inputStoragePoint = this.inputStoragePointNode.getComponent(StoragePoint);
            if (!this._inputStoragePoint) {
                console.error("PeelingMachine: 输入存储点节点上找不到 StoragePoint 组件！");
            }
        }

        // 获取输出存储点组件
        if (this.outputStoragePointNode) {
            this._outputStoragePoint = this.outputStoragePointNode.getComponent(StoragePoint);
        }

        // 获取传送带输入存储点组件
        if (this.conveyorInputStorageNode) {
            this._conveyorInputStoragePoint = this.conveyorInputStorageNode.getComponent(StoragePoint);
        }

        // 获取传送带输出存储点组件
        if (this.conveyorOutputStorageNode) {
            this._conveyorOutputStoragePoint = this.conveyorOutputStorageNode.getComponent(StoragePoint);
        }
        if (this.conveyorOutputStorageNode1) {
            this._conveyorOutputStoragePoint1 = this.conveyorOutputStorageNode1.getComponent(StoragePoint);
        }

        // 音频
        this._audioSource = this.getComponent(AudioSource);
        if (!this._audioSource) {
            this._audioSource = this.addComponent(AudioSource);
        }
    }

    private playProcessingEffects() {
        this.effectPs?.stopEmitting();
        this.effectPs?.play();

        this.effectPs2?.stopEmitting();
        this.effectPs2?.play();
    }

    private stopProcessingEffects() {
        this.effectPs?.stopEmitting();
        this.effectPs2?.stopEmitting();
    }

    /**
     * 启用自动模式（升级后调用）
     * 切换为使用传送带存储点
     */
    public enableAutoMode() {
        this._isAutoMode = true;
        console.log('PeelingMachine: 已切换为自动模式');
    }

    public get isAutoMode(): boolean {
        return this._isAutoMode;
    }

    public addAutoInput(woodNode: Node) {
        if (!woodNode || !woodNode.isValid) return;
        woodNode.setParent(this.node, true);
        this._inputQueue.push(woodNode);
        if (!this._isAutoProcessing) {
            this.processAutoInput();
        }
    }

    /**
     * 获取当前使用的输入存储点
     */
    private getActiveInputStorage(): StoragePoint | null {
        if (this._isAutoMode && this._conveyorInputStoragePoint) {
            return this._conveyorInputStoragePoint;
        }
        return this._inputStoragePoint;
    }

    /**
     * 获取当前使用的输出存储点
     */
    private getActiveOutputStorage(): StoragePoint | null {
        // if (this.chippingMachine && this.chippingMachine.isAutoMode && this._conveyorOutputStoragePoint1) {
        //     return this._conveyorOutputStoragePoint1;
        // }
        if (this._isAutoMode && this._conveyorOutputStoragePoint) {
            return this._conveyorOutputStoragePoint;
        }
        return this._outputStoragePoint;
    }

    update(deltaTime: number) {
        // 自动从输入存储点获取资源
        const activeInput = this.getActiveInputStorage();
        if (activeInput && !this._isAutoProcessing) {
            this._autoFetchTimer += deltaTime;
            if (this._autoFetchTimer >= this.autoFetchInterval) {
                this._autoFetchTimer = 0;
                this.fetchFromInputStorage();
            }
        }

        // 自动处理输入队列中的木材
        if (!this._isAutoProcessing && this._inputQueue.length > 0) {
            this.processAutoInput();
        }
    }

    /**
     * 从输入存储点获取资源
     */
    private fetchFromInputStorage() {
        const activeInput = this.getActiveInputStorage();
        if (!activeInput || activeInput.amount < 1) {
            return;
        }

        // 从输入存储点移除资源
        const resource = activeInput.removeResource(4);
        if (!resource || !resource.isValid) {
            return;
        }

        Tween.stopAllByTarget(resource);

        resource.setParent(this.node, true);
        // let rotation = this.node.eulerAngles.clone();
        // rotation.y = 135;
        // resource.setRotationFromEuler(rotation);

        // 将资源加入处理队列
        this._inputQueue.push(resource);
    }

    /**
     * 木材进入输入区域（来自传送带）
     */
    private onWoodEnterInput(event: ITriggerEvent) {
        const woodNode = event.otherCollider.node;
        const wood = woodNode.getComponent(Wood);

        if (wood && wood.woodType === WoodType.RawWood && !wood.isCollected) {
            wood.isCollected = true;
            this._inputQueue.push(woodNode);
        }
    }

    /**
     * 自动处理输入队列中的木材
     * 流程：从输入存储点取出 → A 点 → B 点（播放加工动画）→ 销毁并生成产出 → 传送带 → 输出存储点
     */
    private processAutoInput() {
        if (this._inputQueue.length === 0) return;

        const woodNode = this._inputQueue.shift();
        if (!woodNode || !woodNode.isValid) {
            return;
        }

        this._isAutoProcessing = true;

        // 触发引导：第一次操作去皮机
        GuideManager.instance?.onFirstOperatePeelingMachine();

        // 设置父节点
        woodNode.setParent(this.node);

        // 获取 A 点和 B 点位置
        const pointA = this.processPointA ? this.processPointA.worldPosition.clone() : this.node.worldPosition.clone();
        const pointB = this.processPointB ? this.processPointB.worldPosition.clone() : this.node.worldPosition.clone();

        // 计算 A→B 的距离和时间
        const distanceAB = Vec3.distance(pointA, pointB);
        const processDuration = distanceAB / this.conveyorSpeed;

        // 记录起始位置和旋转
        const startPos = woodNode.worldPosition.clone();
        const startRotY = woodNode.eulerAngles.y;
        const targetRotY = startRotY + 90; // 旋转90度

        // 计算抛物线中间点（顶点）
        const midPoint = new Vec3(
            (startPos.x + pointA.x) / 2,
            Math.max(startPos.y, pointA.y) + 2, // 抛物线顶点高度
            (startPos.z + pointA.z) / 2
        );

        // 动画流程
        let t = tween(woodNode);
        
        if (this._isAutoMode) {
            t = t.to(0.08, {
                worldPosition: pointA,
                eulerAngles: new Vec3(woodNode.eulerAngles.x, targetRotY, woodNode.eulerAngles.z)
            }, { easing: 'sineOut' });
        } else {
            // 第一步：抛物线移动到 A 点，同时旋转90度（分两段）
            t = t.to(0.15, { 
                worldPosition: midPoint,
                eulerAngles: new Vec3(woodNode.eulerAngles.x, startRotY + 45, woodNode.eulerAngles.z)
            }, { easing: 'sineOut' })
            .to(0.15, { 
                worldPosition: pointA,
                eulerAngles: new Vec3(woodNode.eulerAngles.x, targetRotY, woodNode.eulerAngles.z)
            }, { easing: 'sineIn' });
        }
        
        t.call(() => {
                // 到达 A 点，开始播放机器工作动画
                this.playMachineAnimation(true);
                this.playProcessingEffects();
                
                
                // 第二步：从 A 点移动到 B 点（加工过程），带 Z 轴摇摆
                const actualDuration = processDuration > 0 ? processDuration : this.processingTime;
                const bobHeight = 1; // 摇摆幅度
                const bobFrequency = 0; // 摇摆次数
                const startTime = Date.now();
                const startPos = pointA.clone();
                
                // 使用 schedule 手动更新位置和摇摆
                const updateCallback = () => {
                    if (!woodNode.isValid) {
                        this.unschedule(updateCallback);
                        return;
                    }
                    
                    const elapsed = (Date.now() - startTime) / 1000;
                    const ratio = Math.min(elapsed / actualDuration, 1.0);
                    
                    // 计算基础位置（线性插值 A -> B）
                    const basePos = new Vec3();
                    Vec3.lerp(basePos, startPos, pointB, ratio);
                    
                    // 计算 Z 轴摇摆偏移（正弦波，逐渐减弱）
                    const bobOffset = Math.sin(ratio * Math.PI * 2 * bobFrequency) * bobHeight * (1 - ratio);
                    basePos.z += bobOffset;
                    
                    woodNode.setWorldPosition(basePos);
                    
                    // 动画完成
                    if (ratio >= 1.0) {
                        this.unschedule(updateCallback);
                        // 到达 B 点，停止机器动画
                        this.playMachineAnimation(false);
                        this.stopProcessingEffects();
                        // 播放加工音效
                        if (this.processSound && this._audioSource) {
                            this._audioSource.playOneShot(this.processSound, 0.5);
                        }
                        // 销毁原资源
                        woodNode.destroy();
                        // 生成产出资源
                        this.spawnOutput();
                        this._isAutoProcessing = false;
                    }
                };
                
                // 每帧更新
                this.schedule(updateCallback, 0);
            })
            .start();
    }

    /**
     * 播放/停止机器工作动画
     */
    private playMachineAnimation(play: boolean) {
        if (!this.machineAnimNode) return;

        const anim = this.machineAnimNode.getComponent('cc.Animation');
        if (anim) {
            if (play) {
                (anim as any).play();
            } else {
                (anim as any).stop();
            }
        }
    }

    /**
     * 生成加工产品并沿轨道运输
     */
    private spawnOutput() {
        if (!this.outputPrefab) {
            console.warn("PeelingMachine: 没有设置输出预制体！");
            return;
        }

        const output = instantiate(this.outputPrefab);

        // 确保有Wood组件并设置类型
        let woodScript = output.getComponent(Wood);
        if (!woodScript) {
            woodScript = output.addComponent(Wood);
        }
        woodScript.woodType = WoodType.PeeledWood;
        woodScript.isCollected = false;

        // 禁用物理（如果有）
        const rb = output.getComponent(RigidBody);
        if (rb) rb.enabled = false;
        const col = output.getComponent(Collider);
        if (col) col.enabled = false;

        // 设置父节点为机器节点（运输过程中）
        output.setParent(this.node);

        // 设置初始位置（加工区域终点 B）
        const startPos = this.processPointB ? this.processPointB.worldPosition.clone() : this.node.worldPosition.clone();
        output.setWorldPosition(startPos);

        let activeWaypoints = this.conveyorWaypoints;
        // if (this.chippingMachine && this.chippingMachine.isAutoMode && this.conveyorWaypoints1 && this.conveyorWaypoints1.length > 0) {
        //     activeWaypoints = this.conveyorWaypoints1;
        // }

        // 如果有轨道路径点，沿路径运输
        if (activeWaypoints && activeWaypoints.length > 0) {
            this.animateAlongConveyor(output, col, activeWaypoints);
        } else {
            // 没有轨道，直接飞到堆放位置
            this.animateToStorage(output, col);
        }
    }

    /**
     * 沿轨道路径运输动画
     */
    private animateAlongConveyor(output: Node, col: Collider | null, waypoints: Node[] = this.conveyorWaypoints) {
        let tweenChain = tween(output);

        // 依次经过每个路径点
        for (let i = 0; i < waypoints.length; i++) {
            const waypoint = waypoints[i];
            if (!waypoint) continue;

            const targetPos = waypoint.worldPosition.clone();
            const currentPos = i === 0
                ? (this.processPointB ? this.processPointB.worldPosition : this.node.worldPosition)
                : waypoints[i - 1].worldPosition;

            // 根据距离计算时间
            const distance = Vec3.distance(currentPos, targetPos);
            const duration = distance / this.conveyorSpeed;

            // 先朝向目标点，再移动
            tweenChain = tweenChain
                .call(() => {
                    this.lookAtTarget(output, targetPos);
                })
                .to(duration, { worldPosition: targetPos });
        }

        // 先增加计数器
        this._outputCount++;
        const finalPos = this.calculateStackPosition();
        const lastWaypointPos = waypoints.length > 0
            ? waypoints[waypoints.length - 1].worldPosition
            : this.node.worldPosition;
        const finalDistance = Vec3.distance(lastWaypointPos, finalPos);
        const finalDuration = finalDistance / this.conveyorSpeed;

        tweenChain
            .call(() => {
                this.lookAtTarget(output, finalPos);
            })
            .call(() => {
                // 如果开启了自动模式且目标机器也是自动模式，则直接推送
                // if (this.chippingMachine && this.chippingMachine.isAutoMode) {
                //     this.chippingMachine.addAutoInput(output);
                // } else {
                    // 获取当前使用的输出存储点
                    const activeOutput = this.getActiveOutputStorage();
                    const animType = this._isAutoMode ? 0 : 4;
                    if (activeOutput) {
                        activeOutput.addResource(output, 4);
                    } 
                // }
            })
            .start();
    }

    /**
     * 让节点朝向目标位置（Y轴旋转）
     */
    private lookAtTarget(node: Node, targetPos: Vec3) {
        const currentPos = node.worldPosition;
        const direction = new Vec3();
        Vec3.subtract(direction, targetPos, currentPos);

        if (direction.x !== 0 || direction.z !== 0) {
            const angleY = Math.atan2(direction.x, direction.z) * 180 / Math.PI;
            const currentEuler = node.eulerAngles.clone();
            node.setRotationFromEuler(currentEuler.x, angleY, currentEuler.z);
        }
    }

    /**
     * 直接飞到堆放位置（无轨道时使用）
     */
    private animateToStorage(output: Node, col: Collider | null) {
        this._outputCount++;
        const finalPos = this.calculateStackPosition();

        tween(output)
            .to(0.5, { worldPosition: finalPos }, { easing: 'backOut' })
            .call(() => {
                const activeOutput = this.getActiveOutputStorage();
                if (activeOutput) {
                    activeOutput.addResource(output, 1);
                } else {
                    const currentWorldPos = output.worldPosition.clone();

                    if (this.outputStorage) {
                        output.setParent(this.outputStorage);
                    }

                    output.setWorldPosition(currentWorldPos);
                    this.enablePhysics(output);
                }
            })
            .start();
    }

    /**
     * 计算堆叠位置
     */
    private calculateStackPosition(): Vec3 {
        const basePos = this.outputStorage
            ? this.outputStorage.worldPosition.clone()
            : this.node.worldPosition.clone();

        const index = this._outputCount - 1;
        const row = Math.floor(index / 5) % 5;
        const col = index % 5;
        const layer = Math.floor(index / 25);

        const spacing = 0.5;

        const stackPos = new Vec3(
            basePos.x + (col - 2) * spacing,
            basePos.y + layer * 0.3 + 1.0,
            basePos.z + (row - 2) * spacing
        );

        stackPos.x += (Math.random() - 0.5) * 0.3;
        stackPos.z += (Math.random() - 0.5) * 0.3;

        return stackPos;
    }

    /**
     * 启用物理让木材自然堆叠
     */
    private enablePhysics(node: Node) {
        let col = node.getComponent(Collider);
        if (!col) {
            col = node.addComponent(BoxCollider);
            (col as any).size = { x: 0.5, y: 0.3, z: 0.5 };
        }
        col.isTrigger = false;
        col.enabled = true;

        let rb = node.getComponent(RigidBody);
        if (!rb) {
            rb = node.addComponent(RigidBody);
        }
        rb.type = RigidBody.Type.DYNAMIC;
        rb.mass = 1;
        rb.linearDamping = 0.5;
        rb.angularDamping = 0.5;
        rb.enabled = true;
    }

    onDestroy() {
        if (this.inputZone) {
            const inputCollider = this.inputZone.getComponent(Collider);
            if (inputCollider) {
                inputCollider.off('onTriggerEnter', this.onWoodEnterInput, this);
            }
        }
    }
}
