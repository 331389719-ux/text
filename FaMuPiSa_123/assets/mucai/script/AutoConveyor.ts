import { _decorator, Component, Node, Vec3, tween, Collider, RigidBody, Prefab, instantiate, BoxCollider, Enum, ICollisionEvent, ITriggerEvent } from 'cc';
import { Wood, WoodType } from './Wood';
import { Tween } from 'cc';
import { StoragePoint } from '../_Scripts/Resource/StoragePoint';
import { UpgradeManager } from './UpgradeManager';
import { find } from 'cc';
import { PeelingMachine } from './PeelingMachine';
import { ResourceObj } from '../_Scripts/Resource/ResourceObj';
import { ResourceType } from '../_Scripts/ResourceManager/ResourceType';
const { ccclass, property } = _decorator;

/**
 * 自动传送带（StoragePoint 版本）
 * 从源 StoragePoint 取出资源，沿预定路径传送到目标位置
 * 适用于 StoragePoint 数据系统
 */
@ccclass('AutoConveyor')
export class AutoConveyor extends Component {

    @property({ type: Node, tooltip: "源存储点节点（从这里取出木材）" })
    sourceStorageNode: Node = null;

    @property({ type: [Node], tooltip: "传送路径点（按顺序排列）" })
    waypoints: Node[] = [];

    @property({ type: Node, tooltip: "输出位置（木材最终到达的位置）" })
    outputPoint: Node = null;

    @property({ type: Node, tooltip: "目标存储点节点（可选，木材传送到这里）" })
    targetStorageNode: Node = null;

    @property({ tooltip: "传送速度（每秒移动距离）" })
    speed: number = 5;

    @property({ tooltip: "取货间隔（秒）" })
    fetchInterval: number = 1.0;

    @property({ tooltip: "最大同时传送数量" })
    maxItems: number = 5;

    @property({ tooltip: "是否自动启动（节点激活时自动开始）" })
    autoStart: boolean = false;

    @property({ tooltip: "机器类型（0=自动生成资源，其他=从存储点取资源）" })
    autoMachine: number = 0;

    @property({ type: Prefab, tooltip: "自动生成的资源预制体（autoMachine=0 时使用）" })
    resourcePrefab: Prefab = null;

    @property({ type: Node, tooltip: "资源生成位置（autoMachine=0 时使用）" })
    spawnPoint: Node = null;

    @property({ tooltip: "资源生成间隔（秒，autoMachine=0 时使用）" })
    spawnInterval: number = 2.0;

    @property({ type: Node, tooltip: "去皮机节点" })
    peelingMachineNode: Node = null;

    // 回调
    @property({ tooltip: "启动传送带时，是否给附近披萨开启物理" })
    enableNearbyPizzaPhysicsOnStart: boolean = true;

    @property({ type: Node, tooltip: "搜索附近披萨时使用的根节点，不填则遍历整个场景" })
    nearbyPizzaSearchRoot: Node = null;

    @property({ type: Node, tooltip: "检测附近披萨的中心点，不填则使用当前传送带节点" })
    nearbyPizzaCenterNode: Node = null;

    @property({ tooltip: "启动传送带时，开启披萨物理的检测半径" })
    nearbyPizzaPhysicsRadius: number = 4;

    @property({ tooltip: "启动传送带后，额外补扫附近资源的次数" })
    nearbyPizzaPhysicsRetryCount: number = 5;

    @property({ tooltip: "启动传送带后，每次补扫的间隔秒数" })
    nearbyPizzaPhysicsRetryInterval: number = 0.15;

    @property({ tooltip: "披萨节点名称关键词，多个用逗号分隔" })
    pizzaNameKeywords: string = '披萨,pizza';

    @property({ type: Enum(ResourceType), tooltip: "披萨资源类型过滤，NONE 表示只按名称关键词匹配" })
    nearbyPizzaResourceType: ResourceType = ResourceType.NONE;

    public onItemDelivered: ((item: Node) => void) | null = null;

    // 私有属性
    private _isRunning: boolean = false;
    private _itemsOnBelt: Set<Node> = new Set();
    private _sourceStorage: StoragePoint = null;
    private _targetStorage: StoragePoint = null;
    private _fetchTimer: number = 0;
    private _nearbyPizzaRetryRemain: number = 0;
    private _nearbyPizzaNodes: Set<Node> = new Set();
    private _conveyorCleanupColliders: Collider[] = [];

    start() {
        this.initializeStoragePoints();

        if (this.autoStart) {
            this.startConveyor();
        }

        // find("Player/WoodSocket").getComponent(StoragePoint).clearStorage();

        if(this.autoMachine == 0)
        {
            UpgradeManager.instance.onUpgrade1Unlocked();
            // find("WoodSpawnArea").getComponent(Collider).enabled = false;
            // find("Tiles/Tile1").getComponent(Collider).enabled = false;
            // const table = find("CJ/桌子/桌子5");
            // tween(table).to(0.3, { scale: new Vec3(0, 0, 0) }).start();

            // const tile1 = find("Tiles/Tile1").getComponent(StoragePoint);
            // tile1.clearStorage();
        }
        else 
        {
            UpgradeManager.instance.onUpgrade2Unlocked();
            // find("Tiles/Tile2").getComponent(Collider).enabled = false;
            // find("Tiles/Tile3").getComponent(Collider).enabled = false;

            //  const table = find("CJ/桌子/桌子2");
            // tween(table).to(0.3, { scale: new Vec3(0, 0, 0) }).start();

            // const table1 = find("CJ/桌子/桌子3");
            // tween(table1).to(0.3, { scale: new Vec3(0, 0, 0) }).start();

            // const tile2 = find("Tiles/Tile2").getComponent(StoragePoint);
            // tile2.clearStorage();

            // const tile3 = find("Tiles/Tile3").getComponent(StoragePoint);
            // tile3.clearStorage();

            // const processA = find("ChippingMachine/ProcessPointA");
            // const aPos = processA.position.clone();
            // aPos.x = 0.85;
            // processA.position = aPos;
        }
    }

    onEnable() {
        this.initializeStoragePoints();
        if (this._isRunning && this.enableNearbyPizzaPhysicsOnStart) {
            this.enableNearbyPizzaPhysics();
            this.startNearbyPizzaPhysicsRetry();
            this.bindConveyorCleanupColliders();
        }
    }

    onDisable() {
        this.unschedule(this.retryEnableNearbyPizzaPhysics);
        this.unbindConveyorCleanupColliders();
    }

    /**
     * 初始化存储点引用
     */
    private initializeStoragePoints() {
        if (this.sourceStorageNode) {
            this._sourceStorage = this.sourceStorageNode.getComponent(StoragePoint);
            if (this._sourceStorage) {
                console.log(`AutoConveyor: 源存储点已设置 (${this.sourceStorageNode.name})`);
            } else {
                console.error('AutoConveyor: 源节点上没有 StoragePoint 组件！');
            }
        } else {
            console.error('AutoConveyor: sourceStorageNode 未配置！');
        }

        if (this.targetStorageNode) {
            this._targetStorage = this.targetStorageNode.getComponent(StoragePoint);
            if (this._targetStorage) {
                console.log(`AutoConveyor: 目标存储点已设置 (${this.targetStorageNode.name})`);
            }
        }
    }

    update(deltaTime: number) {
        if (!this._isRunning) return;

        // autoMachine=0 时自动生成资源
        if (this.autoMachine === 0) {
            this._fetchTimer += deltaTime;
            if (this._fetchTimer >= this.spawnInterval) {
                this._fetchTimer = 0;
                this.trySpawnAndTransport();
            }
            return;
        }

        // 其他模式：从源存储点取货
        if (!this._sourceStorage) return;
        this._fetchTimer += deltaTime;
        if (this._fetchTimer >= this.fetchInterval) {
            this._fetchTimer = 0;
            this.tryFetchFromSource();
        }
    }

    /**
     * 自动生成资源并传送（autoMachine=0 时使用）
     */
    private trySpawnAndTransport() {
        if (this._itemsOnBelt.size >= this.maxItems) return;
        if (!this.resourcePrefab) {
            console.warn('AutoConveyor: 未设置资源预制体 (resourcePrefab)');
            return;
        }

        // 生成资源
        const resource = instantiate(this.resourcePrefab);
        resource.setParent(this.node);

        // 设置生成位置
        if (this.spawnPoint) {
            resource.setWorldPosition(this.spawnPoint.worldPosition);
        } else if (this.waypoints.length > 0) {
            resource.setWorldPosition(this.waypoints[0].worldPosition);
        } else {
            resource.setWorldPosition(this.node.worldPosition);
        }

        console.log(`AutoConveyor: 自动生成资源 ${resource.name}, 开始传送`);

        // 开始传送
        this.transportItem(resource);
    }

    /**
     * 尝试从源存储点取出资源
     */
    private tryFetchFromSource() {
        if (!this._sourceStorage) return;
        if (this._itemsOnBelt.size >= this.maxItems) return;
        if (this._sourceStorage.amount <= 0) return;

        // 从存储点移除资源
        const resource = this._sourceStorage.removeResource(4); // 使用动画类型4

        Tween.stopAllByTarget(resource);

        if (!resource || !resource.isValid) {
            console.log('AutoConveyor: 没有可取的资源');
            return;
        }

        console.log(`AutoConveyor: 取出资源 ${resource.name}, 开始传送`);

        // 开始传送
        this.transportItem(resource);
    }

    /**
     * 传送资源
     */
    private transportItem(item: Node) {
        this._itemsOnBelt.add(item);

        // 禁用物理
        const rb = item.getComponent(RigidBody);
        if (rb) rb.enabled = false;
        const col = item.getComponent(Collider);
        if (col) col.enabled = false;

        // 设置父节点为传送带节点
        const startPos = item.worldPosition.clone();
        item.setParent(this.node);
        item.setWorldPosition(startPos);

        // 构建路径动画
        let tweenChain = tween(item);
        let lastPos = item.worldPosition.clone();

        // 经过所有路径点
        for (const waypoint of this.waypoints) {
            if (!waypoint) continue;
            const targetPos = waypoint.worldPosition.clone();
            const distance = Vec3.distance(lastPos, targetPos);
            const duration = distance / this.speed;

            // 让物品始终垂直于移动方向
            tweenChain = tweenChain
                .call(() => this.lookAtTarget(item, targetPos))
                .to(duration, { worldPosition: targetPos });
            lastPos = targetPos;
        }

        // 到达输出点
        if (this.outputPoint) {
            const outputPos = this.outputPoint.worldPosition.clone();
            const distance = Vec3.distance(lastPos, outputPos);
            const duration = distance / this.speed;

            tweenChain = tweenChain
                // .call(() => this.lookAtTarget(item, outputPos))
                .to(duration, { worldPosition: outputPos });
            lastPos = outputPos;
        }

        tweenChain.call(() => {
            this._itemsOnBelt.delete(item);

            // let pushedToMachine = false;
            // 当 conveyor=0 时尝试直接推送给 PeelingMachine
            // if (this.autoMachine === 0) {
            //     const peeling = this.peelingMachineNode.getComponent(PeelingMachine);
            //     if (peeling && peeling.isAutoMode) {
            //         peeling.addAutoInput(item);
            //         pushedToMachine = true;
            //     }
            // }

            // if (!pushedToMachine) {
            this._targetStorage.addResource(item, 4);
                // this._targetStorage.addResoruceNormal(item);
            // }
        }).start()
    }

    /**
     * 让节点垂直于目标方向（Y轴旋转+90度）
     */
    private lookAtTarget(node: Node, targetPos: Vec3) {
        const currentPos = node.worldPosition;
        const direction = new Vec3();
        Vec3.subtract(direction, targetPos, currentPos);

        if (direction.x !== 0 || direction.z !== 0) {
            const angleY = Math.atan2(direction.x, direction.z) * 180 / Math.PI;
            const currentEuler = node.eulerAngles.clone();
            node.setRotationFromEuler(0, angleY, 0);
        }
    }

    /**
     * 启动传送带
     */
    public startConveyor() {
        if (this.enableNearbyPizzaPhysicsOnStart) {
            this.enableNearbyPizzaPhysics();
            this.startNearbyPizzaPhysicsRetry();
            this.bindConveyorCleanupColliders();
        }

        this._isRunning = true;
        this._fetchTimer = this.fetchInterval; // 立即开始第一次取货
        console.log('AutoConveyor: 传送带已启动');
    }

    /**
     * 停止传送带
     */
    public stopConveyor() {
        this._isRunning = false;
        this._nearbyPizzaRetryRemain = 0;
        this.unschedule(this.retryEnableNearbyPizzaPhysics);
        this.unbindConveyorCleanupColliders();
        this._nearbyPizzaNodes.clear();
        console.log('AutoConveyor: 传送带已停止');
    }

    /**
     * 设置速度倍率（用于升级后加速）
     */
    public setSpeedMultiplier(multiplier: number) {
        this.speed *= multiplier;
        this.fetchInterval /= multiplier;
        console.log(`AutoConveyor: 速度已调整为 ${this.speed}，取货间隔 ${this.fetchInterval}`);
    }

    /**
     * 传送带是否运行中
     */
    public isRunning(): boolean {
        return this._isRunning;
    }

    /**
     * 获取传送中的物品数量
     */
    public getItemCount(): number {
        return this._itemsOnBelt.size;
    }

    private startNearbyPizzaPhysicsRetry() {
        this.unschedule(this.retryEnableNearbyPizzaPhysics);
        this._nearbyPizzaRetryRemain = Math.max(0, Math.floor(this.nearbyPizzaPhysicsRetryCount));

        if (this._nearbyPizzaRetryRemain > 0) {
            this.scheduleOnce(
                this.retryEnableNearbyPizzaPhysics,
                Math.max(0.01, this.nearbyPizzaPhysicsRetryInterval)
            );
        }
    }

    private retryEnableNearbyPizzaPhysics = () => {
        if (!this._isRunning || this._nearbyPizzaRetryRemain <= 0) {
            return;
        }

        this.enableNearbyPizzaPhysics();
        this._nearbyPizzaRetryRemain--;

        if (this._nearbyPizzaRetryRemain > 0) {
            this.scheduleOnce(
                this.retryEnableNearbyPizzaPhysics,
                Math.max(0.01, this.nearbyPizzaPhysicsRetryInterval)
            );
        }
    };

    private enableNearbyPizzaPhysics() {
        if (this.nearbyPizzaPhysicsRadius <= 0) {
            return;
        }

        const root = this.nearbyPizzaSearchRoot ?? this.node.scene ?? this.node;
        const center = this.nearbyPizzaCenterNode?.worldPosition ?? this.node.worldPosition;
        const nearbyPizzaNodes = new Set<Node>();
        this.collectNearbyPizzaNodes(root, center, nearbyPizzaNodes);

        let enabledCount = 0;
        for (const pizzaNode of nearbyPizzaNodes) {
            if (this.enablePhysicsForPizza(pizzaNode)) {
                this._nearbyPizzaNodes.add(pizzaNode);
                enabledCount++;
            }
        }

        if (enabledCount > 0) {
            console.log(`AutoConveyor: enabled physics for ${enabledCount} nearby pizza nodes`);
        }
    }

    private collectNearbyPizzaNodes(node: Node, center: Vec3, results: Set<Node>) {
        if (!node || !node.isValid) {
            return;
        }

        if (this.isPizzaNode(node)) {
            const physicsTarget = this.findPizzaPhysicsTarget(node);
            if (physicsTarget && this.isNodeWithinPizzaPhysicsRange(physicsTarget, center)) {
                results.add(physicsTarget);
            }
        }

        for (const child of node.children) {
            this.collectNearbyPizzaNodes(child, center, results);
        }
    }

    private isPizzaNode(node: Node): boolean {
        const resourceObj = node.getComponent(ResourceObj);
        if (
            resourceObj &&
            this.nearbyPizzaResourceType !== ResourceType.NONE &&
            resourceObj.type === this.nearbyPizzaResourceType
        ) {
            return true;
        }

        const lowerCaseName = node.name.toLowerCase();
        return this.getPizzaNameKeywords().some(keyword => lowerCaseName.includes(keyword));
    }

    private getPizzaNameKeywords(): string[] {
        return this.pizzaNameKeywords
            .split(',')
            .map(keyword => keyword.trim().toLowerCase())
            .filter(Boolean);
    }

    private findPizzaPhysicsTarget(node: Node): Node | null {
        let current: Node | null = node;

        while (current && current.isValid) {
            if (
                current.getComponent(ResourceObj) ||
                current.getComponent(RigidBody) ||
                current.getComponent(Collider)
            ) {
                return current;
            }

            current = current.parent;
        }

        return node;
    }

    private isNodeWithinPizzaPhysicsRange(node: Node, center: Vec3): boolean {
        return Vec3.distance(node.worldPosition, center) <= this.nearbyPizzaPhysicsRadius;
    }

    private enablePhysicsForPizza(node: Node): boolean {
        if (!node || !node.isValid) {
            return false;
        }

        const colliders = node.getComponentsInChildren(Collider);
        if (colliders.length <= 0) {
            const collider = node.addComponent(BoxCollider);
            collider.size = new Vec3(0.5, 0.2, 0.5);
            colliders.push(collider);
        }

        for (const collider of colliders) {
            if (!collider || !collider.isValid) {
                continue;
            }

            collider.isTrigger = false;
            collider.enabled = true;
        }

        const rigidBodies = node.getComponentsInChildren(RigidBody);
        if (rigidBodies.length <= 0) {
            rigidBodies.push(node.addComponent(RigidBody));
        }

        for (const rigidBody of rigidBodies) {
            if (!rigidBody || !rigidBody.isValid) {
                continue;
            }

            rigidBody.type = RigidBody.Type.DYNAMIC;
            rigidBody.mass = Math.max(rigidBody.mass || 0, 0.1);
            rigidBody.linearDamping = Math.max(rigidBody.linearDamping || 0, 0.1);
            rigidBody.angularDamping = Math.max(rigidBody.angularDamping || 0, 0.1);
            rigidBody.enabled = true;
            (rigidBody as any).wakeUp?.();
        }

        return true;
    }

    private bindConveyorCleanupColliders() {
        this.unbindConveyorCleanupColliders();

        const cleanupNodes = ['Node', 'Node-001']
            .map(nodeName => this.findChildByNameDeep(this.node, nodeName))
            .filter((node): node is Node => !!node);
        const boundColliders = new Set<Collider>();

        for (const cleanupNode of cleanupNodes) {
            const colliders = cleanupNode.getComponentsInChildren(Collider);
            for (const collider of colliders) {
                if (!collider || !collider.isValid || boundColliders.has(collider)) {
                    continue;
                }

                collider.enabled = true;
                collider.on('onCollisionEnter', this.onConveyorCleanupCollisionEnter, this);
                collider.on('onTriggerEnter', this.onConveyorCleanupTriggerEnter, this);
                this._conveyorCleanupColliders.push(collider);
                boundColliders.add(collider);
            }
        }
    }

    private unbindConveyorCleanupColliders() {
        for (const collider of this._conveyorCleanupColliders) {
            if (!collider || !collider.isValid) {
                continue;
            }

            collider.off('onCollisionEnter', this.onConveyorCleanupCollisionEnter, this);
            collider.off('onTriggerEnter', this.onConveyorCleanupTriggerEnter, this);
        }

        this._conveyorCleanupColliders.length = 0;
    }

    private onConveyorCleanupCollisionEnter = (event: ICollisionEvent) => {
        this.destroyCollidedNearbyPizzaResource(event.otherCollider?.node);
    };

    private onConveyorCleanupTriggerEnter = (event: ITriggerEvent) => {
        this.destroyCollidedNearbyPizzaResource(event.otherCollider?.node);
    };

    private destroyCollidedNearbyPizzaResource(hitNode: Node | null | undefined) {
        const resourceNode = this.findTrackedNearbyPizzaNode(hitNode);
        if (!resourceNode) {
            return;
        }

        this.destroyNearbyPizzaResource(resourceNode);
    }

    private findTrackedNearbyPizzaNode(startNode: Node | null | undefined): Node | null {
        let current: Node | null = startNode ?? null;

        while (current && current.isValid) {
            if (this._nearbyPizzaNodes.has(current)) {
                return current;
            }

            current = current.parent;
        }

        return null;
    }

    private destroyNearbyPizzaResource(resourceNode: Node) {
        this._nearbyPizzaNodes.delete(resourceNode);
        Tween.stopAllByTarget(resourceNode);
        resourceNode.destroy();
    }

    private findChildByNameDeep(node: Node, targetName: string): Node | null {
        for (const child of node.children) {
            if (child.name === targetName) {
                return child;
            }

            const result = this.findChildByNameDeep(child, targetName);
            if (result) {
                return result;
            }
        }

        return null;
    }
}
