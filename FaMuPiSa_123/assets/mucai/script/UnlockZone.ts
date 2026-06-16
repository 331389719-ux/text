import { _decorator, Component, Node, Vec3, Collider, ITriggerEvent, tween, Label } from 'cc';
import { StoragePoint } from '../_Scripts/Resource/StoragePoint';
const { ccclass, property } = _decorator;

/**
 * 解锁区域
 * 玩家进入后消耗金币解锁
 */
@ccclass('UnlockZone')
export class UnlockZone extends Component {

    @property({ type: Node, tooltip: "玩家节点" })
    playerNode: Node = null;

    @property({ type: Node, tooltip: "玩家金币存储点节点（StoragePoint 组件）" })
    playerCoinStorageNode: Node = null;

    // 解锁所需金币数量（由 UpgradeManager 设置）
    public requiredCoins: number = 50;

    @property({ tooltip: "每次消耗金币数量" })
    coinsPerTick: number = 1;

    @property({ tooltip: "消耗间隔（秒）" })
    consumeInterval: number = 0.1;

    @property({ type: Node, tooltip: "进度填充节点（通过缩放Y显示进度）" })
    progressFill: Node = null;

    @property({ type: Label, tooltip: "剩余金币数量标签" })
    coinLabel: Label = null;

    // 回调
    public onUnlocked: (() => void) | null = null;

    // 私有属性
    private _playerCoinStorage: StoragePoint = null;
    private _isPlayerInside: boolean = false;
    private _consumedCoins: number = 0;
    private _consumeTimer: number = 0;
    private _isUnlocked: boolean = false;
    private _initialFillScale: Vec3 = new Vec3(1, 1, 1);

    onEnable() {
        // 节点激活时重新初始化
        this.initCollider();

        // 重新获取玩家金币存储点
        if (this.playerCoinStorageNode && !this._playerCoinStorage) {
            this._playerCoinStorage = this.playerCoinStorageNode.getComponent(StoragePoint);
            console.log('UnlockZone onEnable: playerCoinStorage =', this._playerCoinStorage ? '已获取' : 'null');
        }

        // 重置状态
        this._isPlayerInside = false;
        this._consumeTimer = 0;
    }

    start() {
        // 获取玩家金币存储点
        if (this.playerCoinStorageNode) {
            this._playerCoinStorage = this.playerCoinStorageNode.getComponent(StoragePoint);
            if (this._playerCoinStorage) {
                console.log('UnlockZone: 成功获取 StoragePoint');
            } else {
                console.error('UnlockZone: 找不到 StoragePoint 组件！');
            }
        } else {
            console.error('UnlockZone: 未设置 playerCoinStorageNode！');
        }

        // 设置碰撞检测
        this.initCollider();

        // 初始化进度条（从0开始）
        if (this.progressFill) {
            this._initialFillScale = this.progressFill.scale.clone();
            this.progressFill.setScale(this._initialFillScale.x, 0, this._initialFillScale.z);
        }

        // 初始化显示
        this.updateDisplay();
    }

    private initCollider() {
        const collider = this.node.getComponent(Collider);
        if (collider) {
            // 先移除旧的监听（避免重复）
            collider.off('onTriggerEnter', this.onPlayerEnter, this);
            collider.off('onTriggerExit', this.onPlayerExit, this);
            // 添加新的监听
            collider.on('onTriggerEnter', this.onPlayerEnter, this);
            collider.on('onTriggerExit', this.onPlayerExit, this);
        } else {
            console.error('UnlockZone: 找不到 Collider 组件！');
        }
    }

    update(deltaTime: number) {
        if (this._isUnlocked) return;
        if (!this._isPlayerInside) return;

        if (!this._playerCoinStorage) {
            return;
        }

        // 玩家在区域内时持续消耗金币
        this._consumeTimer += deltaTime;
        if (this._consumeTimer >= this.consumeInterval) {
            this._consumeTimer = 0;
            this.consumeCoins();
        }
    }

    private onPlayerEnter(event: ITriggerEvent) {
        const otherNode = event.otherCollider.node;

        // 检查是否是玩家或玩家子节点
        if (this.isPlayerNode(otherNode)) {
            this._isPlayerInside = true;
            this._consumeTimer = 0;
            console.log('UnlockZone: 玩家进入区域');
        }
    }

    private onPlayerExit(event: ITriggerEvent) {
        const otherNode = event.otherCollider.node;

        if (this.isPlayerNode(otherNode)) {
            this._isPlayerInside = false;
        }
    }

    /**
     * 检查节点是否是玩家
     */
    private isPlayerNode(node: Node): boolean {
        if (!this.playerNode) return false;

        // 直接是玩家节点
        if (node === this.playerNode) return true;

        // 是玩家的子节点
        if (node.parent === this.playerNode) return true;

        // 检查节点名称是否包含 Player
        if (node.name.toLowerCase().includes('player')) return true;

        // 检查父节点名称
        if (node.parent && node.parent.name.toLowerCase().includes('player')) return true;

        return false;
    }

    /**
     * 消耗金币
     */
    private consumeCoins() {
        if (this._isUnlocked) return;

        const remaining = this.requiredCoins - this._consumedCoins;
        if (remaining <= 0) return;

        // 检查玩家金币存储点的金币数量
        const coinCount = this._playerCoinStorage.amount;
        console.log(`UnlockZone: 尝试消耗金币, 玩家金币=${coinCount}, 剩余需要=${remaining}`);

        if (coinCount <= 0) {
            console.log('UnlockZone: 玩家没有金币');
            return;
        }

        // 消耗金币
        const toConsume = Math.min(this.coinsPerTick, remaining, coinCount);

        for (let i = 0; i < toConsume; i++) {
            // 从存储点移除金币（使用 animationType=1，因为 4 需要特殊条件）
            const removedCoin = this._playerCoinStorage.removeResource(1);
            if (removedCoin) {
                console.log('UnlockZone: 成功移除一个金币');
                removedCoin.destroy();
                this._consumedCoins++;
            } else {
                console.log('UnlockZone: removeResource 返回 null');
            }
        }

        // 更新显示
        this.updateDisplay();
        this.updateProgressBar();

        // 检查是否解锁完成
        if (this._consumedCoins >= this.requiredCoins) {
            this.unlock();
        }
    }

    /**
     * 更新进度条
     */
    private updateProgressBar() {
        if (!this.progressFill) return;

        const progress = this._consumedCoins / this.requiredCoins;
        const targetScaleY = this._initialFillScale.y * progress;

        this.progressFill.setScale(
            this._initialFillScale.x,
            targetScaleY,
            this._initialFillScale.z
        );
    }

    /**
     * 更新剩余金币显示
     */
    private updateDisplay() {
        if (this.coinLabel) {
            const remaining = this.requiredCoins - this._consumedCoins;
            this.coinLabel.string = `${remaining}`;
        }
    }

    /**
     * 解锁完成
     */
    private unlock() {
        if (this._isUnlocked) return;
        this._isUnlocked = true;

        console.log(`UnlockZone: 解锁完成！消耗 ${this._consumedCoins} 金币`);

        // 解锁动画：缩小消失
        tween(this.node)
            .to(0.3, { scale: new Vec3(0, 0, 0) }, { easing: 'backIn' })
            .call(() => {
                this.onUnlocked?.();
            })
            .start();
    }

    /**
     * 获取进度
     */
    public getProgress(): number {
        return this._consumedCoins / this.requiredCoins;
    }

    /**
     * 是否已解锁
     */
    public isUnlocked(): boolean {
        return this._isUnlocked;
    }

    onDestroy() {
        const collider = this.node.getComponent(Collider);
        if (collider) {
            collider.off('onTriggerEnter', this.onPlayerEnter, this);
            collider.off('onTriggerExit', this.onPlayerExit, this);
        }
    }
}
