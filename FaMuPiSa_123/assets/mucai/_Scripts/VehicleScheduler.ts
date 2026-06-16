import { _decorator, Component, Node, Prefab, instantiate, Vec3, find, Sprite, Label, tween, ParticleSystem, Animation, AudioSource } from 'cc';
import { VehicleController } from './VehicleController';
import { PlayerDetectionZone } from './PlayerDetectionZone';
import { StoragePoint } from './Resource/StoragePoint';
import { AnimationLibrary } from './AnimationLibrary';
import { ResourceManager } from './Resource/ResourceManager';
import { SellerController, SellerState } from './SellerController';
import { UpgradeManager } from '../script/UpgradeManager';
import { PlayerController } from '../script/PlayerController';
import { AnalyticsManager } from './AnalyticsManager';

const { ccclass, property } = _decorator;

@ccclass('VehicleScheduler')
export class VehicleScheduler extends Component {

    @property({ type: Node })
    fillTip: Node = null!;

    @property
    public fillAmount: number = 4;

    @property(Prefab)
    public vehiclePrefab: Prefab = null!;

    @property(Node)
    public startPoint: Node = null!; // 车辆起始点

    @property(Node)
    public pointB: Node = null!;     // 转向点B

    @property({ type: [Node] })
    public waypointsAB: Node[] = []; // 起点与B点之间的可选路径点列表（可空）

    @property(Node)
    public pointA: Node = null!;     // 装载点A

    @property(Node)
    public pointC: Node = null!;     // 终点C

    @property
    public vehicleCount: number = 5; // 车队中的车辆数量

    @property
    public vehicleSpacing: number = 10; // 车辆之间的固定间隔

    @property
    public moveSpeed: number = 5;    // 车辆移动速度

    @property
    public loadingTime: number = 3;  // 在A点的装载等待时间

    @property({ group: { name: '参数' } })
    collectInterval: number = 1.0; // 收集间隔时间（秒）

    @property({ type: Prefab, group: { name: '金币预制件' } })
    coinPrefab: Prefab = null!;
    @property({ type: Node, group: { name: '金币投放区域' } })
    coinDropArea: Node = null!;
    @property({ group: { name: '参数' } })
    coinReward: number = 5;

    @property
    public tipScaleValue: number = 1;

    @property({ type: SellerController })
    public seller: SellerController = null!;

    @property({ type: Node, tooltip: "升级管理器节点" })
    public upgradeManagerNode: Node = null;

    @property({ tooltip: "是否自动收集（不需要玩家站在区域内）" })
    public autoCollect: boolean = true;

    @property({ type: ParticleSystem })
    public ps: ParticleSystem = null!;

    // 私有属性
    private _firstFlowNotified: boolean = false;

    private _vehicleQueue: VehicleController[] = [];
    private _path: Vec3[] = [];
    private _nextVehicleId = 0;

    // 空闲检测相关
    private _idleTimer: number = 0; // 空闲计时器
    private _lastLoadTime: number = 0; // 上次装货时间
    private _isShowingEmoji: boolean = false; // 是否正在显示 emoji
    private readonly IDLE_TIMEOUT: number = 3; // 空闲超时时间（秒）
    private _isMoving: boolean = false; // 车队是否在移动
    private _lastAudioPlayTime: number = 0;

    private _initializeVehicles() {
        for (let i = 0; i < this.vehicleCount; i++) {
            const vehicleNode = instantiate(this.vehiclePrefab);
            this.node.addChild(vehicleNode);
            vehicleNode.name = "vehicle-" + i;

            const controller = vehicleNode.getComponent(VehicleController) || vehicleNode.addComponent(VehicleController);
            controller.id = this._nextVehicleId++;
            controller.moveSpeed = this.moveSpeed;
            controller.scheduler = this;

            // 计算初始位置，使其在起点处按间隔排好队
            const initialPosition = this._getQueuedStartPosition(i * this.vehicleSpacing);
            vehicleNode.setWorldPosition(initialPosition);
            const firstTarget = this._path.length > 1 ? this._path[1] : this.pointB.worldPosition.clone();
            vehicleNode.lookAt(firstTarget);

            this._vehicleQueue.push(controller);
        }
    }

    private _getQueuedStartPosition(offsetDistance: number): Vec3 {
        const startDirection = this.startPoint.forward.clone().multiplyScalar(-1);
        return this.startPoint.worldPosition.clone().add(startDirection.multiplyScalar(offsetDistance));
    }

    private _syncQueuedVehiclePositions(triggerLoading: boolean) {
        if (this._vehicleQueue.length === 0) return;

        const leader = this._vehicleQueue[0];
        const firstTarget = this._path.length > 1 ? this._path[1] : this.pointB.worldPosition.clone();

        for (let i = 0; i < this._vehicleQueue.length; i++) {
            const vehicle = this._vehicleQueue[i];
            if (vehicle.isDetached) continue;

            const vehicleDistance = this._leaderTotalDistance - (i * this.vehicleSpacing);

            if (vehicleDistance < 0) {
                vehicle.node.setWorldPosition(this._getQueuedStartPosition(-vehicleDistance));
                vehicle.node.lookAt(firstTarget);
                continue;
            }

            if (vehicleDistance >= this._totalPathLength) {
                if (triggerLoading && i === 0 && !leader.isLoading) {
                    this._startLoadingProcess(leader);
                }

                vehicle.node.setWorldPosition(this.pointA.worldPosition);
                const rotation = vehicle.node.eulerAngles.clone();
                rotation.y = 32;
                vehicle.node.eulerAngles = rotation;
                continue;
            }

            const { position, lookAt } = this._getPositionAndLookAtOnPath(vehicleDistance);
            vehicle.node.setWorldPosition(position);
            vehicle.node.lookAt(lookAt);
        }
    }

    private _leaderTotalDistance = 0;
    private _pathSegmentLengths: number[] = [];
    private _totalPathLength = 0;

    start() {
        // 1. 定义路径：起点 -> 若干中间点(可选) -> B -> A
        const midPoints = this.waypointsAB && this.waypointsAB.length > 0
            ? this.waypointsAB.map(n => n.worldPosition.clone())
            : [];
        this._path = [
            this.startPoint.worldPosition.clone(),
            ...midPoints,
            this.pointB.worldPosition.clone(),
            this.pointA.worldPosition.clone()
        ];

        // 2. 计算路径段长度
        for (let i = 0; i < this._path.length - 1; i++) {
            const segmentLength = Vec3.distance(this._path[i], this._path[i + 1]);
            this._pathSegmentLengths.push(segmentLength);
            this._totalPathLength += segmentLength;
        }

        // 3. 初始化车队，并让队首从装载点开始，后车沿路径按间距排开
        this._leaderTotalDistance = this._totalPathLength;
        this._initializeVehicles();
        this._syncQueuedVehiclePositions(true);
    }

    update(deltaTime: number) {
        if (this._vehicleQueue.length === 0) return;

        const leader = this._vehicleQueue[0];

        // 检测车队是否在移动
        const wasMoving = this._isMoving;
        this._isMoving = !leader.isLoading && !leader.isDetached;

        // 如果从停止变为移动，关闭所有 emoji
        if (this._isMoving && !wasMoving) {
            if (this._isShowingEmoji) {
                this.hideAllVehicleEmojis();
            }
        }

        // 如果从移动变为停止，重新计时
        if (!this._isMoving && wasMoving) {
            this._lastLoadTime = Date.now();
            this._idleTimer = 0;
        }

        // 如果队首车辆不在装载中，则整个车队前进
        if (this._isMoving) {
            this._leaderTotalDistance += this.moveSpeed * deltaTime;
        }

        // 根据距离更新队列中每辆车的位置
        this._syncQueuedVehiclePositions(true);
    }

    private _getPositionAndLookAtOnPath(distance: number): { position: Vec3, lookAt: Vec3 } {
        let accumulatedLength = 0;
        for (let i = 0; i < this._pathSegmentLengths.length; i++) {
            const segmentLength = this._pathSegmentLengths[i];
            if (distance <= accumulatedLength + segmentLength) {
                // 车辆在此路径段上
                const startNodePos = this._path[i];
                const endNodePos = this._path[i + 1];
                const distanceIntoSegment = distance - accumulatedLength;
                const t = distanceIntoSegment / segmentLength;

                const position = Vec3.lerp(new Vec3(), startNodePos, endNodePos, t);
                return { position: position, lookAt: endNodePos };
            }
            accumulatedLength += segmentLength;
        }

        // 如果超出总长度，则停在终点A
        return { position: this.pointA.worldPosition.clone(), lookAt: this.pointA.worldPosition.clone() };
    }

    private _startLoadingProcess(leader: VehicleController) {
        leader.isLoading = true;
        this.tryCollectItem(leader);
    }

    private loadComplete(leader: VehicleController) {
        // 从队列中移除
        this._vehicleQueue.shift();

        // 关键修复：更新leader的总距离以反映新队首的位置。
        // 新的队首是旧队首的后一辆车，因此其行驶距离需要减去一个间距，以防止跳跃。
        if (this._vehicleQueue.length > 0) {
            this._leaderTotalDistance -= this.vehicleSpacing;
        }

        // 设置其为脱离状态，并给予最终目标点C
        leader.isLoading = false;
        leader.isDetached = true;
        leader.finalDestination = this.pointC.worldPosition.clone();

        // 当有车离开时，显示剩余车辆的 emoji
        // if (this._vehicleQueue.length > 0 && !this._isShowingEmoji) {
        //     this.showAllVehicleEmojis();
        // }

        // this.fillTip.active = false;
    }

    /**
     * 尝试收集物品
     */
    private async tryCollectItem(leader: VehicleController): Promise<void> {

        var tubiao = find('Tiles/Tile5');
        var playerDetectionZone = tubiao.getComponent(PlayerDetectionZone);

        var npcStoragePoint = leader.getComponentInChildren(StoragePoint);

        var targetStoragePoint = playerDetectionZone.woodStackArea.getComponent(StoragePoint);

        this.fillTip.active = true;
        AnimationLibrary.scaleFadeIn(this.fillTip, 0.1, this.tipScaleValue, null).start();

        const fill = this.fillTip.getChildByName('fill').getComponent(Sprite);
        const amount = this.fillTip.getChildByName('amount').getComponent(Label);

        // 重置空闲计时器
        this._idleTimer = 0;
        this._lastLoadTime = Date.now();

        while (true) {
            // 检查收集条件：自动收集模式 或 玩家在区域内 或 Seller在卖
            const canCollect = this.autoCollect || playerDetectionZone._isPlayerInZone || (this.seller && this.seller.state == SellerState.Selling);

            if (canCollect && targetStoragePoint.amount > 0) {
                // 判断玩家是否停止移动（摇杆输入小于死区）
                // const joystick = PlayerController.instance.joystick;
                // const isPlayerStopped = !joystick || (Math.abs(joystick.horizontalInput) < 0.01 && Math.abs(joystick.verticalInput) < 0.01);
                
                // // 只有玩家停止时才旋转并播放工作动画
                // if (isPlayerStopped) {
                //     const playerNode = PlayerController.instance.node;
                //     const currentEuler = playerNode.eulerAngles.clone();
                //     playerNode.setRotationFromEuler(currentEuler.x, -35, currentEuler.z);
                //     PlayerController.instance.playWork();
                // }
                
                ResourceManager.MoveResource(targetStoragePoint, npcStoragePoint, false, 4, new Vec3(0, 0, 0));

                fill.fillRange = npcStoragePoint.amount / npcStoragePoint.capacity;
                amount.string = (this.fillAmount - npcStoragePoint.amount).toString();

                // 重置空闲计时器（成功装货）
                this._idleTimer = 0;
                this._lastLoadTime = Date.now();
                // 如果正在显示 emoji，隐藏它
                if (this._isShowingEmoji) {
                    this.hideAllVehicleEmojis();
                }

                //this.playLoad(npc);

                if (npcStoragePoint.amount >= npcStoragePoint.capacity) {
                    // PlayerController.instance.playWork();
                    await new Promise((resolve) => setTimeout(resolve, 300));
                    AnimationLibrary.scaleFadeOut(this.fillTip, 0.1, 0, () => {
                        fill.fillRange = 0;
                        amount.string = this.fillAmount.toString();
                    }).start();

                    this.dropCoins(leader);

                    await new Promise((resolve) => setTimeout(resolve, 200));

                    this.loadComplete(leader);

                    await new Promise((resolve) => setTimeout(resolve, 2300));
                    // npcStoragePoint.clearStorage();
                    // leader.node.getChildByName("emoji").active = true;
                    return;
                }
            }
            else{
                PlayerController.instance.stopWork();
                // 更新空闲计时器
                this._idleTimer = (Date.now() - this._lastLoadTime) / 1000;
                
                // 检查是否超过空闲超时时间
                if (this._idleTimer >= this.IDLE_TIMEOUT && !this._isShowingEmoji) {
                    this.showAllVehicleEmojis();
                }
            }
            await new Promise((resolve) => setTimeout(resolve, this.collectInterval * 500));
        }
    }

    /**
     * 显示所有车辆的 emoji 子节点，并播放动画索引1
     */
    private showAllVehicleEmojis(): void {
        this._isShowingEmoji = true;

        if (Date.now() - this._lastAudioPlayTime >= 10000) {
            this.getComponent(AudioSource).play();
            this._lastAudioPlayTime = Date.now();
        }
        
        for (let i = 0; i < this._vehicleQueue.length; i++) {
            const vehicle = this._vehicleQueue[i];
            if (vehicle.isDetached) continue;
            
            // 队首车辆（索引0）不显示 emoji 和动画
            if (i === 0) continue;
            
            const emojiNode = vehicle.node.getChildByName('emoji');
            if (emojiNode) {
                // 显示 emoji 节点（由小到大）
                emojiNode.active = true;
                emojiNode.setScale(0, 0, 0);
                tween(emojiNode)
                    .to(0.15, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' })
                    .start();
                
                // 播放车辆动画索引1（队首已跳过）
                const anim = vehicle.node.getComponentInChildren(Animation);
                if (anim && anim.clips.length > 1) {
                    anim.play(anim.clips[1].name);
                    this.scheduleOnce(() => {
                        anim.play(anim.clips[0].name);
                    }, 1);
                }
            }
        }
        
        // 1秒后隐藏 emoji
        this.scheduleOnce(() => {
            this.hideAllVehicleEmojis();
            // 重置空闲计时器，等待下一次触发
            this._lastLoadTime = Date.now();
            this._idleTimer = 0;

        }, 1);
    }

    /**
     * 隐藏所有车辆的 emoji 子节点
     */
    private hideAllVehicleEmojis(): void {
        this._isShowingEmoji = false;
        
        for (const vehicle of this._vehicleQueue) {
            const emojiNode = vehicle.node.getChildByName('emoji');
            if (emojiNode && emojiNode.active) {
                // 由大到小隐藏
                tween(emojiNode)
                    .to(0.15, { scale: new Vec3(0, 0, 0) }, { easing: 'backIn' })
                    .call(() => {
                        emojiNode.active = false;
                    })
                    .start();
            }
        }
    }

    /**
     * 当车辆到达终点C时由VehicleController调用
     * @param vehicle 到达的车辆
     */
    public onVehicleArrivedAtC(vehicle: VehicleController) {
        // console.log(`车辆 #${vehicle.id} 到达终点C，准备重置。`);
        // 重置车辆状态
        vehicle.isDetached = false;
        vehicle.isInQueue = true;

        // 将其重新加入队列末尾。update循环会自动根据它在队列中的新位置来计算其物理位置。
        this._vehicleQueue.push(vehicle);

        vehicle.getComponentInChildren(StoragePoint).clearStorage();
    }


    private firstDropCoins = true;
    /**
     * 投放金币
     */
    private dropCoins(vehicle: VehicleController): void {
        if (!this.coinPrefab || !this.coinDropArea) {
            console.error('金币预制件或投放区域未设置');
            return;
        }

        this.ps.play();

        var coinStoragePoint = this.coinDropArea.getComponent(StoragePoint);

        for (let i = 0; i < this.coinReward; i++) {
            this.scheduleOnce(() => {
                if (coinStoragePoint.amount >= coinStoragePoint.capacity) return;
                const coin = instantiate(this.coinPrefab);
                coin.setParent(this.coinDropArea);
                coin.setWorldPosition(vehicle.node.getWorldPosition());
                coinStoragePoint.addResource(coin, 4);
            }, i * 0.05);
        }

        if(this.firstDropCoins)
        {
            AnalyticsManager.instance.onlevelProgress25();
            this.firstDropCoins = false;
        }

        // 通知升级管理器：首次流程完成
        this.notifyUpgradeManager();
    }

    /**
     * 通知升级管理器
     */
    private notifyUpgradeManager() {
        if (this._firstFlowNotified) return;
        if (!this.upgradeManagerNode) return;

        const upgradeManager = this.upgradeManagerNode.getComponent(UpgradeManager);
        if (upgradeManager) {
            this._firstFlowNotified = true;
            upgradeManager.onFirstFlowCompleted();
            console.log('VehicleScheduler: 通知升级管理器首次流程完成');
        }
    }

    /**
     * 创建金币
     */
    private createCoin(coinStackCount: number): void {
        const coin = instantiate(this.coinPrefab);

        // 计算金币堆叠位置
        // const stackPos = this.calculateCoinStackPosition(coinStackCount);

        // 设置父节点和位置
        coin.setParent(this.coinDropArea);
        // coin.setPosition(stackPos);

        // 添加掉落动画
        // this.animateCoinDrop(coin, stackPos);
    }

    /**
 * 计算金币堆叠位置（行列层排列）
 */
    private calculateCoinStackPosition(index: number): Vec3 {
        const position = new Vec3();

        var coinStackRows = 3;
        var coinStackColumns = 2;
        var coinRowSpacing = 0.5;
        var coinColumnSpacing = 1;
        var coinLayerHeight = 0.2;

        // 计算当前金币在行列层中的位置
        const coinsPerLayer = coinStackRows * coinStackColumns;
        const layer = Math.floor(index / coinsPerLayer);
        const indexInLayer = index % coinsPerLayer;
        const row = Math.floor(indexInLayer / coinStackColumns);
        const column = indexInLayer % coinStackColumns;

        // 计算实际位置（以投放区域中心为原点）
        const totalRowWidth = (coinStackRows - 1) * coinRowSpacing;
        const totalColumnWidth = (coinStackColumns - 1) * coinColumnSpacing;

        position.x = column * coinColumnSpacing - totalColumnWidth * 0.5;
        position.z = row * coinRowSpacing - totalRowWidth * 0.5;
        position.y = layer * coinLayerHeight;

        return position;
    }

    /**
     * 金币掉落动画
     */
    private animateCoinDrop(coin: Node, targetPosition: Vec3): void {
        // 从高处掉落
        const startPos = targetPosition.clone();
        //startPos.y += 3.0;
        coin.setPosition(startPos);
        coin.setScale(0, 0, 0);

        // 掉落动画
        var tweenAnim = tween(coin)

            .to(0.3, { scale: new Vec3(1.17, 1.17, 1.17) }, {
                easing: 'bounceOut'
            })
            .to(0.2, { scale: new Vec3(1, 1, 1) }, {
                easing: 'bounceOut'
            })
            .call(() => {
                ResourceManager.tweenDicCoin.delete(coin);
            });

        ResourceManager.tweenDicCoin.set(coin, tweenAnim);
        tweenAnim.start();
    }
}
