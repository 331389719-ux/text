import { _decorator, Collider, Component, Enum, ICollisionEvent, ITriggerEvent, Node, RigidBody, Vec3 } from 'cc';
import { GuideManager } from '../_Scripts/GuideManager';
import { StoragePoint } from '../_Scripts/Resource/StoragePoint';
import { PlayerController } from './PlayerController';
import { Wood, WoodType } from './Wood';

const { ccclass, property } = _decorator;

@ccclass('WoodCollector')
export class WoodCollector extends Component {

    @property({ type: Node, tooltip: '玩家木材背包节点，默认自动查找 WoodSocket' })
    public backpackStorageNode: Node = null;

    @property({ tooltip: '拾取动画类型，默认使用抛物线入背包' })
    public collectAnimationType: number = 4;

    @property({ type: Vec3, tooltip: '木材入背包时附加旋转' })
    public collectRotation: Vec3 = Vec3.ZERO.clone();

    @property({ type: Collider, tooltip: '指定用于拾取的碰撞器，不填则自动监听自身和子节点碰撞器' })
    public targetCollider: Collider = null;

    @property({ type: Enum(WoodType), tooltip: '可拾取的木材类型' })
    public collectWoodType: WoodType = WoodType.RawWood;

    private _backpackStorage: StoragePoint = null;
    private _listenedColliders: Collider[] = [];

    protected onLoad(): void {
        this.resolveBackpackStorage();
        this.bindColliders();
    }

    protected onDestroy(): void {
        this.unbindColliders();
    }

    private resolveBackpackStorage(): void {
        if (!this.backpackStorageNode) {
            this.backpackStorageNode = this.node.getChildByName('WoodSocket');
        }

        if (!this.backpackStorageNode) {
            return;
        }

        this._backpackStorage = this.backpackStorageNode.getComponent(StoragePoint);
    }

    private bindColliders(): void {
        const colliders = this.targetCollider
            ? [this.targetCollider]
            : this.node.getComponentsInChildren(Collider);

        for (const collider of colliders) {
            if (!collider) {
                continue;
            }

            collider.on('onTriggerEnter', this.onTriggerEnter, this);
            collider.on('onCollisionEnter', this.onCollisionEnter, this);
            this._listenedColliders.push(collider);
        }
    }

    private unbindColliders(): void {
        for (const collider of this._listenedColliders) {
            if (!collider) {
                continue;
            }

            collider.off('onTriggerEnter', this.onTriggerEnter, this);
            collider.off('onCollisionEnter', this.onCollisionEnter, this);
        }

        this._listenedColliders.length = 0;
    }

    private onTriggerEnter(event: ITriggerEvent): void {
        this.tryCollect(event.otherCollider?.node);
    }

    private onCollisionEnter(event: ICollisionEvent): void {
        this.tryCollect(event.otherCollider?.node);
    }

    private tryCollect(hitNode: Node | null | undefined): void {
        if (!this._backpackStorage || !this._backpackStorage.hasSpace(1)) {
            return;
        }

        if (!this.canCollectWithCurrentBackpack()) {
            return;
        }

        if (!hitNode || !hitNode.isValid) {
            return;
        }

        const woodNode = this.findWoodRoot(hitNode);
        if (!woodNode) {
            return;
        }

        const wood = woodNode.getComponent(Wood);
        if (!wood || wood.isCollected || wood.woodType !== this.collectWoodType) {
            return;
        }

        wood.markCollected();
        this.disableWoodPhysics(woodNode);
        this.detachWoodFromSourceStorage(woodNode);

        const added = this._backpackStorage.addResource(
            woodNode,
            this.collectAnimationType,
            this.collectRotation
        );

        if (!added) {
            wood.reset();
            return;
        }

        // 再补一次，确保资源进入背包后物理和碰撞保持关闭。
        this.disableWoodPhysics(woodNode);

        GuideManager.instance?.onFirstPickupWood();
        PlayerController.instance?.refreshAnimation();
    }

    private canCollectWithCurrentBackpack(): boolean {
        if (!this._backpackStorage || this._backpackStorage.amount <= 0) {
            return true;
        }

        const backpackRoot = this._backpackStorage.stackAreaNode ?? this._backpackStorage.node;
        const woods = backpackRoot?.getComponentsInChildren(Wood) ?? [];
        if (woods.length <= 0) {
            return true;
        }

        return woods.every((wood) => wood && wood.woodType === WoodType.RawWood);
    }

    private disableWoodPhysics(woodNode: Node): void {
        const colliders = [
            ...woodNode.getComponents(Collider),
            ...woodNode.getComponentsInChildren(Collider),
        ];
        for (const collider of colliders) {
            collider.enabled = false;
        }

        const rigidBodies = [
            ...woodNode.getComponents(RigidBody),
            ...woodNode.getComponentsInChildren(RigidBody),
        ];
        for (const rigidBody of rigidBodies) {
            rigidBody.enabled = false;
        }
    }

    private findWoodRoot(startNode: Node): Node | null {
        let current: Node | null = startNode;
        while (current) {
            if (current.getComponent(Wood)) {
                return current;
            }
            current = current.parent;
        }
        return null;
    }

    private detachWoodFromSourceStorage(woodNode: Node): void {
        let current: Node | null = woodNode.parent;
        while (current) {
            const storage = current.getComponent(StoragePoint);
            if (storage) {
                this.removeNodeFromStorage(storage, woodNode);
                return;
            }
            current = current.parent;
        }
    }

    private removeNodeFromStorage(storage: StoragePoint, targetNode: Node): void {
        const storageData = storage as any;
        const resourceDic = storageData.resourceDic as Map<number, { Node: Node }>;
        const removedDic = storageData.removedDic as Map<number, { Node: Node }>;

        if (!resourceDic || !(resourceDic instanceof Map)) {
            return;
        }

        for (const [key, posData] of resourceDic.entries()) {
            if (posData?.Node !== targetNode) {
                continue;
            }

            resourceDic.delete(key);
            if (removedDic instanceof Map) {
                removedDic.set(key, posData);
            }

            storage.amount = Math.max(0, storage.amount - 1);
            return;
        }
    }
}
