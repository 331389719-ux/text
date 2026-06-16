import { _decorator, Component, Node, Prefab, instantiate, Vec3, tween, Collider, ITriggerEvent, AudioSource, AudioClip, RigidBody, BoxCollider, Animation, ParticleSystem, Sprite, Tween, find } from 'cc';
import { Wood, WoodType } from './Wood';
import { StoragePoint } from '../_Scripts/Resource/StoragePoint';
import { PlayerController } from './PlayerController';
const { ccclass, property } = _decorator;

type ProcessingSlotConfig = {
    id: number;
    pointA: Vec3;
    pointB: Vec3;
    spawnPoint: Vec3 | null;
};

/**
 * 切割机控制器
 * 玩家需要站在输入存储点保持不动，机器才会运行
 * 自动从输入存储点获取去皮木进行加工，输出木片到输出存储点
 */
@ccclass('ChippingMachine')
export class ChippingMachine extends Component {

    @property({ type: Prefab, tooltip: "输出资源预制体（木片/成品）" })
    outputPrefab: Prefab = null;

    @property({ type: Node, tooltip: "加工区域起点 A（资源从存储点取出后先移动到这里）" })
    processPointA: Node = null;

    @property({ type: Node, tooltip: "加工区域终点 B（资源在 A→B 过程中被加工，到达后销毁并生成产出）" })
    processPointB: Node = null;

    @property({ type: Node, tooltip: "双工位时第一加工区域起点 A（升级双工位后替换默认第一工位）" })
    dualProcessPointA1: Node = null;

    @property({ type: Node, tooltip: "双工位时第一加工区域终点 B（升级双工位后替换默认第一工位）" })
    dualProcessPointB1: Node = null;

    @property({ type: Node, tooltip: "第二加工区域起点 A（升级双工位后使用）" })
    processPointA2: Node = null;

    @property({ type: Node, tooltip: "第二加工区域终点 B（升级双工位后使用）" })
    processPointB2: Node = null;

    @property({ type: Node, tooltip: "传送带动画节点（默认关闭，加工时播放）" })
    conveyorAnimNode: Node = null;

    @property({ type: Node, tooltip: "切割机动画节点（切割时播放）" })
    machineAnimNode: Node = null;

    @property({ type: Node, tooltip: "产出点（A-B之间的中间点，资源到达此处后销毁并生成产出）" })
    spawnPoint: Node = null;

    @property({ type: Node, tooltip: "双工位时第一产出点（第一工位升级后使用，可选）" })
    dualSpawnPoint1: Node = null;

    @property({ type: Node, tooltip: "第二产出点（第二工位使用，可选）" })
    spawnPoint2: Node = null;

    @property({ type: [Node], tooltip: "轨道路径点（按顺序排列）" })
    conveyorWaypoints: Node[] = [];

    @property({ type: Node, tooltip: "产品堆放区域（轨道终点，无输出存储点时使用）" })
    outputStorage: Node = null;

    @property({ tooltip: "加工时间（秒）- A到B点的基础时间" })
    processingTime: number = 0.5;

    @property({ tooltip: "产出资源在 spawnPoint 停留时间（秒）" })
    spawnPointStayDuration: number = 0;

    @property({ tooltip: "轨道运输速度（每秒移动距离）" })
    conveyorSpeed: number = 3;

    @property({ type: AudioClip, tooltip: "加工音效" })
    processSound: AudioClip = null;

    @property({ type: Node, tooltip: "输入检测区域（传送带投放区，需要 Collider + isTrigger）" })
    inputZone: Node = null;

    @property({ type: Node, tooltip: "输入存储点-手动（玩家需要站在这里，机器才会运行）" })
    inputStoragePointNode: Node = null;

    @property({ type: Node, tooltip: "输出存储点-手动" })
    outputStoragePointNode: Node = null;

    @property({ type: Node, tooltip: "输入存储点-传送带（升级后使用）" })
    conveyorInputStorageNode: Node = null;

    @property({ type: Node, tooltip: "输出存储点-传送带（升级后使用，可选）" })
    conveyorOutputStorageNode: Node = null;

    @property({ tooltip: "自动从存储点获取资源的间隔（秒）" })
    autoFetchInterval: number = 1.0;

    @property({ type: Node, tooltip: "玩家节点（用于检测玩家是否站稳和播放工作动画）" })
    playerNode: Node = null;

    @property({ tooltip: "玩家静止判定阈值（位置变化小于此值视为静止）" })
    stillThreshold: number = 0.1;

    @property({ tooltip: "玩家需要静止的时间（秒）才算站稳" })
    stillDuration: number = 0.3;

    @property({ type: ParticleSystem, tooltip: "效果粒子" })
    effectPs: ParticleSystem = null;

    @property({ type: Node, tooltip: "加工特效节点（会播放其自身及子节点上的粒子系统）" })
    processingEffectNode: Node = null;

    @property({ type: Node, tooltip: "填充提示节点（子节点需要有名为 fill 的 Sprite，用于显示加工进度）" })
    fillTipNode: Node = null;

    // 私有属性
    private _audioSource: AudioSource = null;
    private _outputCount: number = 0;
    private _autoInputQueue: Node[] = [];
    private _activeProcessingSlots: Set<number> = new Set();
    private _activeTransportCount: number = 0;
    private _activeCuttingCount: number = 0;
    private _maxConcurrentProcessingSlots: number = 1;
    private _inputStoragePoint: StoragePoint = null;
    private _outputStoragePoint: StoragePoint = null;
    private _conveyorInputStoragePoint: StoragePoint = null;
    private _conveyorOutputStoragePoint: StoragePoint = null;
    private _autoFetchTimer: number = 0;
    private _isAutoMode: boolean = false; // 是否传送带自动模式

    // 玩家站立检测相关
    private _isPlayerInZone: boolean = false;
    private _isPlayerStanding: boolean = false;
    private _lastPlayerPos: Vec3 = new Vec3();
    private _stillTimer: number = 0;

    // 玩家控制器（用于播放工作动画）
    private _playerController: PlayerController = null;

    // 动画组件缓存
    private _conveyorAnim: Animation = null;
    private _machineAnim: Animation = null;

    // 是否正在播放动画
    private _isAnimPlaying: boolean = false;

    onLoad() {
        // 在 onLoad 中停止动画，确保在 Animation 的 playOnLoad 之前执行
        this.stopAllMachineAnimations();

        // 延迟一帧再次停止，确保覆盖 playOnLoad
        this.scheduleOnce(() => {
            this.stopAllMachineAnimations();
        }, 0);
    }

    /**
     * 停止所有机器动画
     */
    private stopAllMachineAnimations() {
        if (this.conveyorAnimNode) {
            const anim = this.conveyorAnimNode.getComponent(Animation);
            if (anim) {
                anim.stop();
            }
        }
        if (this.machineAnimNode) {
            const anim = this.machineAnimNode.getComponent(Animation);
            if (anim) {
                anim.stop();
            }
        }
        this.stopProcessingEffects();
    }

    private playProcessingEffects() {
        this.effectPs?.stopEmitting();
        this.effectPs?.play();

        const particleSystems = this.processingEffectNode?.getComponentsInChildren(ParticleSystem) ?? [];
        for (const particleSystem of particleSystems) {
            particleSystem.stopEmitting();
            particleSystem.play();
        }
    }

    private stopProcessingEffects() {
        this.effectPs?.stopEmitting();

        const particleSystems = this.processingEffectNode?.getComponentsInChildren(ParticleSystem) ?? [];
        for (const particleSystem of particleSystems) {
            particleSystem.stopEmitting();
        }
    }

    start() {
        // 设置输入区域碰撞检测（接收传送带木材）
        if (this.inputZone) {
            const inputCollider = this.inputZone.getComponent(Collider);
            if (inputCollider) {
                inputCollider.on('onTriggerEnter', this.onWoodEnterInput, this);
            }
        }

        // 获取输入存储点组件，并设置玩家检测
        if (this.inputStoragePointNode) {
            this._inputStoragePoint = this.inputStoragePointNode.getComponent(StoragePoint);
            if (!this._inputStoragePoint) {
                console.error("ChippingMachine: 输入存储点节点上找不到 StoragePoint 组件！");
            }

            // 复用输入存储点的 Collider 检测玩家进入
            const standCollider = this.inputStoragePointNode.getComponent(Collider);
            if (standCollider) {
                standCollider.on('onTriggerEnter', this.onPlayerEnterZone, this);
                standCollider.on('onTriggerExit', this.onPlayerExitZone, this);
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

        // 初始化玩家位置和控制器
        if (this.playerNode) {
            this._lastPlayerPos = this.playerNode.worldPosition.clone();
            this._playerController = this.playerNode.getComponent(PlayerController);
        }

        // 获取动画组件
        if (this.conveyorAnimNode) {
            this._conveyorAnim = this.conveyorAnimNode.getComponent(Animation);
            // 默认关闭传送带动画
            if (this._conveyorAnim) {
                this._conveyorAnim.stop();
            }
        }
        if (this.machineAnimNode) {
            this._machineAnim = this.machineAnimNode.getComponent(Animation);
            // 默认关闭切割机动画
            if (this._machineAnim) {
                this._machineAnim.stop();
            }
        }

        // 音频
        this._audioSource = this.getComponent(AudioSource);
        if (!this._audioSource) {
            this._audioSource = this.addComponent(AudioSource);
        }
    }

    /**
     * 启用自动模式（升级后调用）
     * 自动模式下不需要玩家站稳才能运行
     */
    public enableAutoMode() {
        this._isAutoMode = true;
        console.log('ChippingMachine: 已切换为自动模式');
    }

    public enableDualProcessing() {
        if (!this.hasSecondaryProcessingSlot()) {
            console.warn('ChippingMachine: 第二工位点位未配置完整，无法启用双工位处理');
            return;
        }

        this._maxConcurrentProcessingSlots = 2;
        this.autoFetchInterval = 0.05;
        this._autoFetchTimer = 0;
        console.log('ChippingMachine: 已启用双工位处理');
        this.tryStartQueuedProcessing();
    }

    public get isAutoMode(): boolean {
        return this._isAutoMode;
    }

    public addAutoInput(woodNode: Node) {
        if (!woodNode || !woodNode.isValid) return;
        this._autoInputQueue.push(woodNode);
        this.tryStartQueuedProcessing();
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
        if (this._isAutoMode && this._conveyorOutputStoragePoint) {
            return this._conveyorOutputStoragePoint;
        }
        return this._outputStoragePoint;
    }

    update(deltaTime: number) {
        // 检测玩家是否站立不动
        this.checkPlayerStanding(deltaTime);

        // 只有机器可运行时才处理
        if (!this.canMachineRun()) {
            return;
        }

        // 自动从输入存储点获取资源
        const activeInput = this.getActiveInputStorage();
        if (activeInput && this.shouldFetchFromInputStorage()) {
            this._autoFetchTimer += deltaTime;
            if (this._autoFetchTimer >= this.autoFetchInterval) {
                this._autoFetchTimer = 0;
                this.fetchFromInputStorage();
            }
        } else {
            this._autoFetchTimer = 0;
        }

        // 自动处理传送带输入队列中的木材
        this.tryStartQueuedProcessing();
    }

    /**
     * 检查机器是否可以运行
     * 自动模式下始终运行，手动模式下需要玩家站稳
     */
    private canMachineRun(): boolean {
        // 自动模式下始终运行
        if (this._isAutoMode) {
            return true;
        }
        // 如果没有配置玩家节点，机器始终运行
        if (!this.playerNode) {
            return true;
        }
        // 手动模式需要玩家在区域内且站稳
        return this._isPlayerInZone && this._isPlayerStanding;
    }

    /**
     * 检测玩家是否站立不动
     */
    private checkPlayerStanding(deltaTime: number) {
        if (!this.playerNode || !this._isPlayerInZone) {
            this._isPlayerStanding = false;
            this._stillTimer = 0;
            return;
        }

        const currentPos = this.playerNode.worldPosition;
        const distance = Vec3.distance(currentPos, this._lastPlayerPos);

        if (distance < this.stillThreshold) {
            // 玩家几乎没动
            this._stillTimer += deltaTime;
            if (this._stillTimer >= this.stillDuration && !this._isPlayerStanding) {
                this._isPlayerStanding = true;
                // 玩家站稳后播放工作动画
                // this.playPlayerWorkAnimation(true);
            }
        } else {
            // 玩家在移动
            if (this._isPlayerStanding) {
                // 玩家移动时停止工作动画
                // this.playPlayerWorkAnimation(false);
            }
            // this._stillTimer = 0;
            // this._isPlayerStanding = false;
        }

        this._lastPlayerPos = currentPos.clone();
    }

    /**
     * 玩家进入站立区域（复用 inputStoragePointNode 的 Collider）
     */
    private onPlayerEnterZone(event: ITriggerEvent) {
        this._isPlayerInZone = true;
        return;

        if (!this.playerNode) return;
        const otherNode = event.otherCollider.node;
        if (otherNode === this.playerNode || otherNode.parent === this.playerNode) {
            this._isPlayerInZone = true;
            this._stillTimer = 0;
        }
    }

    /**
     * 玩家离开站立区域
     */
    private onPlayerExitZone(event: ITriggerEvent) {
        if (!this.playerNode) return;
        const otherNode = event.otherCollider.node;
        if (otherNode === this.playerNode || otherNode.parent === this.playerNode) {
            // this._isPlayerInZone = false;
            // this._isPlayerStanding = false;
            // 玩家离开时停止工作动画
            // this.playPlayerWorkAnimation(false);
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

        Tween.stopAllByTarget(resource);

        if (resource && resource.isValid) {
            resource.setParent(this.node, true);
            let rotation = this.node.eulerAngles.clone();
            rotation.y = 90;
            resource.setRotationFromEuler(rotation);
            // 将资源加入处理队列
            this._autoInputQueue.push(resource);
        }
    }

    /**
     * 木材进入输入区域（来自传送带）
     */
    private onWoodEnterInput(event: ITriggerEvent) {
        const woodNode = event.otherCollider.node;
        const wood = woodNode.getComponent(Wood);

        if (wood && wood.woodType === WoodType.PeeledWood && !wood.isCollected) {
            wood.isCollected = true;
            this._autoInputQueue.push(woodNode);
        }
    }

    private hasSecondaryProcessingSlot(): boolean {
        return !!(this.processPointA2 && this.processPointB2);
    }

    private hasDualPrimaryProcessingSlot(): boolean {
        return !!(this.dualProcessPointA1 && this.dualProcessPointB1);
    }

    private getEnabledProcessingSlotCount(): number {
        return this.hasSecondaryProcessingSlot()
            ? Math.min(this._maxConcurrentProcessingSlots, 2)
            : 1;
    }

    private isProcessingBusy(): boolean {
        return this._activeProcessingSlots.size >= this.getEnabledProcessingSlotCount();
    }

    private shouldFetchFromInputStorage(): boolean {
        return (this._activeProcessingSlots.size + this._autoInputQueue.length) < this.getEnabledProcessingSlotCount();
    }

    private tryStartQueuedProcessing() {
        if (!this.canMachineRun()) {
            return;
        }

        while (this._autoInputQueue.length > 0 && !this.isProcessingBusy()) {
            this.processAutoInput();
        }
    }

    private acquireProcessingSlot(): ProcessingSlotConfig | null {
        const useDualPrimarySlot = this.getEnabledProcessingSlotCount() > 1 && this.hasDualPrimaryProcessingSlot();
        const primaryPointANode = useDualPrimarySlot ? this.dualProcessPointA1 : this.processPointA;
        const primaryPointBNode = useDualPrimarySlot ? this.dualProcessPointB1 : this.processPointB;
        const primarySpawnNode = useDualPrimarySlot
            ? (this.dualSpawnPoint1 || this.spawnPoint)
            : this.spawnPoint;

        const slots: ProcessingSlotConfig[] = [
            {
                id: 0,
                pointA: primaryPointANode ? primaryPointANode.worldPosition.clone() : this.node.worldPosition.clone(),
                pointB: primaryPointBNode ? primaryPointBNode.worldPosition.clone() : this.node.worldPosition.clone(),
                spawnPoint: primarySpawnNode ? primarySpawnNode.worldPosition.clone() : null
            }
        ];

        if (this.getEnabledProcessingSlotCount() > 1) {
            slots.push({
                id: 1,
                pointA: this.processPointA2 ? this.processPointA2.worldPosition.clone() : this.node.worldPosition.clone(),
                pointB: this.processPointB2 ? this.processPointB2.worldPosition.clone() : this.node.worldPosition.clone(),
                spawnPoint: this.spawnPoint2 ? this.spawnPoint2.worldPosition.clone() : null
            });
        }

        for (const slot of slots) {
            if (!this._activeProcessingSlots.has(slot.id)) {
                this._activeProcessingSlots.add(slot.id);
                return slot;
            }
        }

        return null;
    }

    private releaseProcessingSlot(slotId: number) {
        this._activeProcessingSlots.delete(slotId);
    }

    private beginTransportCycle() {
        this._activeTransportCount++;
        if (this._activeTransportCount === 1) {
            this.playProcessingEffects();
            this.playConveyorAnimation(true);
        }
    }

    private finishTransportCycle() {
        this._activeTransportCount = Math.max(0, this._activeTransportCount - 1);
        if (this._activeTransportCount === 0) {
            this.stopProcessingEffects();
            this.playConveyorAnimation(false);
        }
    }

    private beginCuttingCycle() {
        this._activeCuttingCount++;
        if (this._activeCuttingCount === 1) {
            this.playMachineAnimation(true);
        }
    }

    private finishCuttingCycle() {
        this._activeCuttingCount = Math.max(0, this._activeCuttingCount - 1);
        if (this._activeCuttingCount === 0) {
            this.playMachineAnimation(false);
        }
    }

    /**
     * 自动处理输入队列中的木材
     * 流程：从输入存储点取出 → A 点 → spawnPoint（中间点销毁并生成产出）→ 产出运送到 B 点
     */
    private processAutoInput() {
        if (this._autoInputQueue.length === 0) return;

        const slot = this.acquireProcessingSlot();
        if (!slot) return;

        const woodNode = this._autoInputQueue.shift();
        if (!woodNode || !woodNode.isValid) {
            this.releaseProcessingSlot(slot.id);
            return;
        }

        // 设置父节点
        woodNode.setParent(this.node);

        // 如果没有设置 spawnPoint，默认使用 A 和 B 的中点
        const midPoint = slot.spawnPoint || new Vec3(
            (slot.pointA.x + slot.pointB.x) / 2,
            (slot.pointA.y + slot.pointB.y) / 2,
            (slot.pointA.z + slot.pointB.z) / 2
        );

        // 计算 A→中间点 的距离和时间
        const distanceToMid = Vec3.distance(slot.pointA, midPoint);
        const durationToMid = distanceToMid / this.conveyorSpeed;
        this.beginTransportCycle();

        // 播放填充提示动画
        // this.playFillTipAnimation(0.3);

        // 动画流程：移动到 A 点，然后移动到中间点，在中间点销毁并生成产出
        tween(woodNode)
            // 第一步：移动到 A 点（传送带运输阶段）
            .call(() => {
            })
            .to(0.3, { worldPosition: slot.pointA }, { easing: 'sineOut' })
            .call(() => {
                // 到达 A 点，停止传送带动画，开始切割动画
                this.beginCuttingCycle();
                // 播放加工音效
                if (this.processSound && this._audioSource) {
                    this._audioSource.playOneShot(this.processSound, 0.5);
                }
            })
            // 第二步：从 A 点移动到中间点
            .to(durationToMid > 0 ? durationToMid : this.processingTime, { worldPosition: midPoint })
            .call(() => {
                // 到达中间点，销毁原资源并生成产出
                // 在中间点位置生成产出并运送到 B 点
                this.scheduleOnce(() => {
                    woodNode.destroy();
                    this.spawnOutputAtPosition(midPoint, slot.pointB);
                    this.finishCuttingCycle();
                    this.releaseProcessingSlot(slot.id);
                    this.tryStartQueuedProcessing();
                }, this.spawnPointStayDuration);
            })
            .start();
    }

    /**
     * 在指定位置生成产出资源并运送到 B 点
     * @param spawnPos 产出位置
     */
    private spawnOutputAtPosition(spawnPos: Vec3, pointB: Vec3) {
        if (!this.outputPrefab) {
            console.warn("ChippingMachine: 没有设置输出预制体！");
            this.finishTransportCycle();
            return;
        }

        const output = instantiate(this.outputPrefab);

        // 确保有Wood组件并设置类型
        let woodScript = output.getComponent(Wood);
        if (!woodScript) {
            woodScript = output.addComponent(Wood);
        }
        woodScript.woodType = WoodType.WoodChip;
        woodScript.isCollected = false;

        // 禁用物理
        const rb = output.getComponent(RigidBody);
        if (rb) rb.enabled = false;
        const col = output.getComponent(Collider);
        if (col) col.enabled = false;

        output.setParent(this.node);

        // 设置初始位置（相遇位置）
        output.setWorldPosition(spawnPos);
        
        // 计算到 B 点的距离和时间
        const distanceToB = Vec3.distance(spawnPos, pointB);
        const durationToB = distanceToB / this.conveyorSpeed;

        // 让产出资源朝向 B 点
        this.lookAtTarget(output, pointB);

        // 动画移动到 B 点
        tween(output)
            // .delay(Math.max(0, this.spawnPointStayDuration))
            .to(durationToB > 0 ? durationToB : this.processingTime, { worldPosition: pointB })
            .call(() => {
                // 到达 B 点后，添加到输出存储点或使用传送带
                if (this._outputStoragePoint) {
                    this._outputStoragePoint.addResource(output, 4);
                } else if (this.conveyorWaypoints.length > 0) {
                    this.animateAlongConveyor(output);
                } else {
                    this.animateToStorage(output);
                }
                this.finishTransportCycle();
            })
            .start();
    }

    /**
     * 播放/停止传送带动画
     */
    private playConveyorAnimation(play: boolean) {
        if (!this._conveyorAnim) return;

        if (play) {
            this._conveyorAnim.play();
        } else {
            this._conveyorAnim.stop();
        }
    }

    /**
     * 播放/停止切割机工作动画
     */
    private playMachineAnimation(play: boolean) {
        if (!this._machineAnim) return;

        if (play) {
            this._machineAnim.play();
        } else {
            // this._machineAnim.stop();
        }
    }

    /**
     * 播放填充提示动画
     * 流程：由小到大出现 → fill 图片填满 → 由大到小消失
     * @param duration 填充动画总时长
     */
    private playFillTipAnimation(duration: number) {
        if (!this.fillTipNode) return;

        duration =  duration / 2;

        // 获取 fill 子节点的 Sprite 组件
        const fillNode = this.fillTipNode.getChildByName('fill');
        const fillSprite = fillNode ? fillNode.getComponent(Sprite) : null;

        // 停止之前的动画
        Tween.stopAllByTarget(this.fillTipNode);
        if (fillSprite) {
            Tween.stopAllByTarget(fillSprite);
        }

        // 初始化状态：缩放为0，fill 为空
        this.fillTipNode.setScale(0, 0, 0);
        this.fillTipNode.active = true;
        if (fillSprite) {
            fillSprite.fillRange = 0;
        }

        // 计算各阶段时长
        const scaleInDuration = 0.05;  // 放大出现时长
        const scaleOutDuration = 0.05; // 缩小消失时长
        const fillDuration = duration - scaleInDuration - scaleOutDuration; // 填充时长

        // 第一步：由小到大出现
        tween(this.fillTipNode)
            .to(scaleInDuration, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' })
            .call(() => {
                // 第二步：fill 图片填满
                if (fillSprite) {
                    tween(fillSprite)
                        .to(fillDuration > 0 ? fillDuration : 0.5, { fillRange: 1 }, { easing: 'linear' })
                        .call(() => {
                            // 第三步：由大到小消失
                            tween(this.fillTipNode)
                                .to(scaleOutDuration, { scale: new Vec3(0, 0, 0) }, { easing: 'backIn' })
                                .call(() => {
                                    this.fillTipNode.active = false;
                                })
                                .start();
                        })
                        .start();
                } else {
                    // 如果没有 fill 子节点，直接等待后消失
                    tween(this.fillTipNode)
                        .delay(fillDuration > 0 ? fillDuration : 0.5)
                        .to(scaleOutDuration, { scale: new Vec3(0, 0, 0) }, { easing: 'backIn' })
                        .call(() => {
                            this.fillTipNode.active = false;
                        })
                        .start();
                }
            })
            .start();
    }

    /**
     * 生成加工产品
     */
    private spawnOutput() {
        if (!this.outputPrefab) {
            console.warn("ChippingMachine: 没有设置输出预制体！");
            return;
        }

        const output = instantiate(this.outputPrefab);

        // 确保有Wood组件并设置类型
        let woodScript = output.getComponent(Wood);
        if (!woodScript) {
            woodScript = output.addComponent(Wood);
        }
        woodScript.woodType = WoodType.WoodChip;
        woodScript.isCollected = false;

        // 禁用物理
        const rb = output.getComponent(RigidBody);
        if (rb) rb.enabled = false;
        const col = output.getComponent(Collider);
        if (col) col.enabled = false;

        output.setParent(this.node);

        // 设置初始位置（加工区域终点 B）
        const startPos = this.processPointB ? this.processPointB.worldPosition.clone() : this.node.worldPosition.clone();
        output.setWorldPosition(startPos);

        // 如果有输出存储点，直接添加到存储点
        if (this._outputStoragePoint) {
            this._outputStoragePoint.addResource(output, 4);
            return;
        }

        // 否则使用传送带或直接飞到堆放位置
        if (this.conveyorWaypoints.length > 0) {
            this.animateAlongConveyor(output);
        } else {
            this.animateToStorage(output);
        }
    }

    /**
     * 沿轨道路径运输动画
     */
    private animateAlongConveyor(output: Node) {
        let tweenChain = tween(output);

        for (let i = 0; i < this.conveyorWaypoints.length; i++) {
            const waypoint = this.conveyorWaypoints[i];
            if (!waypoint) continue;

            const targetPos = waypoint.worldPosition.clone();
            const currentPos = i === 0
                ? output.worldPosition.clone()
                : this.conveyorWaypoints[i - 1].worldPosition;

            const distance = Vec3.distance(currentPos, targetPos);
            const duration = distance / this.conveyorSpeed;

            tweenChain = tweenChain
                .call(() => {
                    this.lookAtTarget(output, targetPos);
                })
                .to(duration, { worldPosition: targetPos });
        }

        // 先增加计数器
        this._outputCount++;
        const finalPos = this.calculateStackPosition();
        const lastWaypointPos = this.conveyorWaypoints.length > 0
            ? this.conveyorWaypoints[this.conveyorWaypoints.length - 1].worldPosition
            : this.node.worldPosition;
        const finalDistance = Vec3.distance(lastWaypointPos, finalPos);
        const finalDuration = finalDistance / this.conveyorSpeed;

        tweenChain
            .call(() => {
                this.lookAtTarget(output, finalPos);
            })
            .to(finalDuration, { worldPosition: finalPos }, { easing: 'sineOut' })
            .call(() => {
                this.finalizeOutput(output);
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
    private animateToStorage(output: Node) {
        this._outputCount++;
        const finalPos = this.calculateStackPosition();

        tween(output)
            .to(0.5, { worldPosition: finalPos }, { easing: 'backOut' })
            .call(() => {
                this.finalizeOutput(output);
            })
            .start();
    }

    /**
     * 完成输出处理
     */
    private finalizeOutput(output: Node) {
        if (this._outputStoragePoint) {
            this._outputStoragePoint.addResource(output, 4);
        } else {
            const currentWorldPos = output.worldPosition.clone();

            if (this.outputStorage) {
                output.setParent(this.outputStorage);
            }

            output.setWorldPosition(currentWorldPos);
            this.enablePhysics(output);
        }
    }

    /**
     * 计算堆叠位置
     */
    private calculateStackPosition(): Vec3 {
        const basePos = this.outputStorage
            ? this.outputStorage.worldPosition.clone()
            : this.node.worldPosition.clone();

        const index = this._outputCount - 1;
        const itemsPerLayer = 9;  // 3x3 网格
        const gridSize = 3;

        const layer = Math.floor(index / itemsPerLayer);
        const indexInLayer = index % itemsPerLayer;
        const row = Math.floor(indexInLayer / gridSize);
        const col = indexInLayer % gridSize;

        const spacing = 0.5;
        const layerHeight = 0.25;

        const stackPos = new Vec3(
            basePos.x + (col - 1) * spacing,
            basePos.y + layer * layerHeight + 1.0,
            basePos.z + (row - 1) * spacing
        );

        stackPos.x += (Math.random() - 0.5) * 0.3;
        stackPos.z += (Math.random() - 0.5) * 0.3;

        return stackPos;
    }

    /**
     * 启用物理让木片自然掉落堆叠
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
        if (this.inputStoragePointNode) {
            const standCollider = this.inputStoragePointNode.getComponent(Collider);
            if (standCollider) {
                standCollider.off('onTriggerEnter', this.onPlayerEnterZone, this);
                standCollider.off('onTriggerExit', this.onPlayerExitZone, this);
            }
        }

        if (this.inputZone) {
            const inputCollider = this.inputZone.getComponent(Collider);
            if (inputCollider) {
                inputCollider.off('onTriggerEnter', this.onWoodEnterInput, this);
            }
        }
    }
}
