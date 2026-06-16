import { _decorator, Collider, Component, Node, Prefab, RigidBody, find, instantiate, Vec3, randomRange } from 'cc';
import { Wood } from './Wood';
import { StoragePoint } from '../_Scripts/Resource/StoragePoint';
const { ccclass, property } = _decorator;

/**
 * 木头生成器
 * 在指定区域内随机生成木头，当木材被取出后自动补充
 */
@ccclass('WoodSpawner')
export class WoodSpawner extends Component {

    @property({ type: Prefab, tooltip: "木头预制体" })
    woodPrefab: Prefab = null;

    @property({ type: [Prefab], tooltip: "随机木头预制体列表，优先于单个木头预制体" })
    woodPrefabs: Prefab[] = [];

    @property({ tooltip: "生成数量" })
    spawnCount: number = 30;

    @property({ type: [Node], tooltip: "随机生成区域四角点；配置4个点时会在四点包围范围内生成" })
    spawnAreaPoints: Node[] = [];

    @property({ tooltip: "生成区域大小 (X方向)" })
    areaWidth: number = 10;

    @property({ tooltip: "生成区域大小 (Z方向)" })
    areaDepth: number = 10;

    @property({ tooltip: "最小高度 (Y)" })
    minHeight: number = 0.5;

    @property({ tooltip: "最大高度 (Y)" })
    maxHeight: number = 2;

    @property({ tooltip: "是否随机旋转" })
    randomRotation: boolean = true;

    @property({ type: Node, tooltip: "生成木头的父节点（留空则用当前节点）" })
    parentNode: Node = null;

    @property({ type: Node, tooltip: "玩家节点（留空自动查找 Player）" })
    playerNode: Node = null;

    @property({ tooltip: "自动补充木材（当木材被取出后重新生成）" })
    autoRespawn: boolean = true;

    @property({ tooltip: "补充延迟时间（秒）" })
    respawnDelay: number = 1.0;

    @property({ tooltip: "补货检查间隔（秒）" })
    respawnCheckInterval: number = 0.2;

    @property({ tooltip: "木头启用碰撞的半径" })
    colliderActiveRadius: number = 12;

    @property({ tooltip: "碰撞开关检测间隔（秒）" })
    colliderCheckInterval: number = 0.2;

    @property({ tooltip: "新生成资源至少保持开启的时间（秒）" })
    minColliderActiveDurationAfterSpawn: number = 1.0;

    // 当前存活的木材节点列表
    private _spawnedWoods: Node[] = [];
    private _woodColliderMap: Map<Node, Collider[]> = new Map();
    private _woodRigidBodyMap: Map<Node, RigidBody[]> = new Map();
    private _woodSpawnTimeMap: Map<Node, number> = new Map();
    private _colliderCheckTimer: number = 0;
    private _respawnCheckTimer: number = 0;
    private _nextRespawnTimestamp: number = 0;

    protected onLoad(): void {
        this.resolvePlayerNode();
    }

    start() {
        this.spawnWoods();
        this._respawnCheckTimer = 0;
        this._nextRespawnTimestamp = 0;
        this.updateWoodColliderStates(true);
    }

    update(deltaTime: number) {
        if (this.autoRespawn) {
            this._respawnCheckTimer += deltaTime;
            if (this._respawnCheckTimer >= Math.max(0.05, this.respawnCheckInterval)) {
                this._respawnCheckTimer = 0;
                this.checkAndRespawn();
            }
        }

        this._colliderCheckTimer += deltaTime;
        if (this._colliderCheckTimer >= this.colliderCheckInterval) {
            this._colliderCheckTimer = 0;
            this.updateWoodColliderStates();
        }
    }

    private resolvePlayerNode(): void {
        if (!this.playerNode) {
            this.playerNode = find('Player');
        }
    }

    private hasWoodPrefab(): boolean {
        return !!this.woodPrefab || this.woodPrefabs.some((prefab) => !!prefab);
    }

    private getRandomWoodPrefab(): Prefab | null {
        const prefabs = this.woodPrefabs.filter((prefab) => !!prefab);
        if (prefabs.length > 0) {
            return prefabs[Math.floor(Math.random() * prefabs.length)];
        }

        return this.woodPrefab;
    }

    private getRandomSpawnPosition(): Vec3 {
        const points = this.spawnAreaPoints
            .slice(0, 4)
            .filter((node) => !!node && node.isValid)
            .map((node) => node.worldPosition.clone());

        if (points.length >= 4) {
            const minX = Math.min(...points.map((point) => point.x));
            const maxX = Math.max(...points.map((point) => point.x));
            const minZ = Math.min(...points.map((point) => point.z));
            const maxZ = Math.max(...points.map((point) => point.z));
            const averageY = points.reduce((sum, point) => sum + point.y, 0) / points.length;

            return new Vec3(
                randomRange(minX, maxX),
                averageY + randomRange(this.minHeight, this.maxHeight),
                randomRange(minZ, maxZ)
            );
        }

        const centerPos = this.node.worldPosition;
        return new Vec3(
            centerPos.x + randomRange(-this.areaWidth / 2, this.areaWidth / 2),
            centerPos.y + randomRange(this.minHeight, this.maxHeight),
            centerPos.z + randomRange(-this.areaDepth / 2, this.areaDepth / 2)
        );
    }

    private applyRandomRotation(wood: Node): void {
        if (!this.randomRotation) {
            return;
        }

        const rotX = randomRange(-30, 30);
        const rotY = randomRange(0, 360);
        const rotZ = randomRange(-30, 30);
        wood.setRotationFromEuler(rotX, rotY, rotZ);
    }

    private registerWood(wood: Node): void {
        if (!wood) {
            return;
        }

        let woodComp = wood.getComponent(Wood);
        if (!woodComp) {
            woodComp = wood.addComponent(Wood);
        }

        this._spawnedWoods.push(wood);
        this._woodColliderMap.set(wood, wood.getComponentsInChildren(Collider));
        this._woodRigidBodyMap.set(wood, wood.getComponentsInChildren(RigidBody));
        this._woodSpawnTimeMap.set(wood, Date.now());
        wood.off(Wood.EVENT_COLLECTED, this.onWoodCollected, this);
        wood.on(Wood.EVENT_COLLECTED, this.onWoodCollected, this);
        this.updateSingleWoodColliderState(wood, true);
    }

    private cleanupWoodTracking(wood: Node): void {
        if (wood && wood.isValid) {
            wood.off(Wood.EVENT_COLLECTED, this.onWoodCollected, this);
        }
        this._woodColliderMap.delete(wood);
        this._woodRigidBodyMap.delete(wood);
        this._woodSpawnTimeMap.delete(wood);
    }

    private onWoodCollected(woodNode: Node): void {
        if (!woodNode) {
            return;
        }

        this.cleanupWoodTracking(woodNode);
        const index = this._spawnedWoods.indexOf(woodNode);
        if (index >= 0) {
            this._spawnedWoods.splice(index, 1);
        }
    }

    private updateWoodColliderStates(force: boolean = false): void {
        this.resolvePlayerNode();

        for (const wood of this._spawnedWoods) {
            this.updateSingleWoodColliderState(wood, force);
        }
    }

    private updateSingleWoodColliderState(wood: Node, force: boolean = false): void {
        if (!wood || !wood.isValid) {
            return;
        }

        const colliders = this._woodColliderMap.get(wood);
        const rigidBodies = this._woodRigidBodyMap.get(wood);
        if ((!colliders || colliders.length <= 0) && (!rigidBodies || rigidBodies.length <= 0)) {
            return;
        }

        const shouldEnable = this.shouldEnableWoodCollider(wood);
        for (const rigidBody of rigidBodies ?? []) {
            if (!rigidBody || !rigidBody.isValid) {
                continue;
            }

            if (force || rigidBody.enabled !== shouldEnable) {
                rigidBody.enabled = shouldEnable;
            }
        }

        for (const collider of colliders) {
            if (!collider || !collider.isValid) {
                continue;
            }

            if (force || collider.enabled !== shouldEnable) {
                collider.enabled = shouldEnable;
            }
        }
    }

    private shouldEnableWoodCollider(wood: Node): boolean {
        const spawnTime = this._woodSpawnTimeMap.get(wood);
        if (spawnTime != null) {
            const activeDuration = Math.max(0, this.minColliderActiveDurationAfterSpawn) * 1000;
            if (Date.now() - spawnTime < activeDuration) {
                return true;
            }
        }

        if (!this.playerNode || !this.playerNode.isValid) {
            return true;
        }

        const dx = wood.worldPosition.x - this.playerNode.worldPosition.x;
        const dz = wood.worldPosition.z - this.playerNode.worldPosition.z;
        const radius = Math.max(0, this.colliderActiveRadius);

        return dx * dx + dz * dz <= radius * radius;
    }

    /**
     * 检查并补充木材
     */
    private checkAndRespawn(): void {
        // 清理已销毁或已被取走的木材引用
        this._spawnedWoods = this._spawnedWoods.filter(wood => {
            if (!wood || !wood.isValid) {
                this.cleanupWoodTracking(wood);
                return false;
            }
            // 检查木材是否仍在父节点下（未被取走）
            const parent = this.parentNode || this.node;
            if (wood.parent !== parent) {
                this.cleanupWoodTracking(wood);
                return false;
            }
            // 检查是否已被标记为收集
            const woodComp = wood.getComponent(Wood);
            if (woodComp && woodComp.isCollected) {
                this.cleanupWoodTracking(wood);
                return false;
            }
            return true;
        });

        // 计算需要补充的数量
        const needCount = this.spawnCount - this._spawnedWoods.length;
        if (needCount <= 0) {
            this._nextRespawnTimestamp = 0;
            return;
        }

        const now = Date.now();
        if (this._nextRespawnTimestamp <= 0) {
            this._nextRespawnTimestamp = now + Math.max(0, this.respawnDelay) * 1000;
            return;
        }

        if (now < this._nextRespawnTimestamp) {
            return;
        }

        for (let i = 0; i < needCount; i++) {
            this.spawnSingleWood();
        }

        this._nextRespawnTimestamp = 0;
    }

    /**
     * 生成单个木材
     */
    private spawnSingleWood(): void {
        const prefab = this.getRandomWoodPrefab();
        if (!prefab) {
            return;
        }

        const parent = this.parentNode || this.node;

        const wood = instantiate(prefab);
        wood.setParent(parent);

        wood.setWorldPosition(this.getRandomSpawnPosition());
        this.applyRandomRotation(wood);

        this.registerWood(wood);
    }

    /**
     * 生成木头
     */
    public spawnWoods(): void {
        if (!this.hasWoodPrefab()) {
            console.error("WoodSpawner: 请设置木头预制体或随机木头预制体列表！");
            return;
        }

        console.log(`开始生成 ${this.spawnCount} 个木头...`);

        for (let i = 0; i < this.spawnCount; i++) {
            this.spawnSingleWood();
        }

        console.log(`✓ 生成完成！共 ${this.spawnCount} 个木头`);
    }

    /**
     * 清除所有生成的木头
     */
    public clearAll(): void {
        const parent = this.parentNode || this.node;
        const children = [...parent.children];
        for (const child of children) {
            if (child.getComponent(Wood)) {
                this.cleanupWoodTracking(child);
                child.destroy();
            }
        }
        this._spawnedWoods = [];
        this._respawnCheckTimer = 0;
        this._nextRespawnTimestamp = 0;
        console.log("已清除所有木头");
    }

    /**
     * 获取当前木材数量
     */
    public getCurrentCount(): number {
        return this._spawnedWoods.length;
    }
}
