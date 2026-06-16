import { _decorator, Component, Node, Enum } from 'cc';
const { ccclass, property } = _decorator;

/**
 * 资源类型枚举
 */
export enum WoodType {
    RawWood = 0,      // 原木
    PeeledWood = 1,   // 去皮木材
    WoodChip = 2,     // 木片/成品
}

/**
 * 木材资源组件
 * 挂载在可被收集的木头节点上
 */
@ccclass('Wood')
export class Wood extends Component {
    public static readonly EVENT_COLLECTED = 'wood-collected';

    @property({ type: Enum(WoodType), tooltip: "木材类型" })
    public woodType: WoodType = WoodType.RawWood;

    // 标记是否已经被收集，防止重复触发
    public isCollected: boolean = false;

    public markCollected(): void {
        if (this.isCollected) {
            return;
        }

        this.isCollected = true;
        this.node.emit(Wood.EVENT_COLLECTED, this.node);
    }

    /**
     * 重置为可收集状态
     */
    public reset(): void {
        this.isCollected = false;
    }

    /**
     * 获取木材类型名称（用于调试）
     */
    public getTypeName(): string {
        switch (this.woodType) {
            case WoodType.RawWood: return "原木";
            case WoodType.PeeledWood: return "去皮木材";
            case WoodType.WoodChip: return "木片";
            default: return "未知";
        }
    }
}
