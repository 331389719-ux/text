import { _decorator, Component, Vec3, Node, Enum, tween, Root, Quat, AudioSource, Prefab, instantiate, Tween } from 'cc';
import { ResourceManager } from './ResourceManager';
import { GameManager } from '../GameManager';
import { ResourceObj } from './ResourceObj';
import { ResourceType } from '../ResourceManager/ResourceType';
import { MaxTip } from '../UI/MaxTip';

const { ccclass, property } = _decorator;

/**
 * 资源类型
 */
// export enum ResourceType {
//     Wood1 = 0,
//     Wood2 = 1,
//     Wood3 = 2,
//     Coin = 3,
// }

export class PosData{
    pos: Vec3;
    Node: Node;
    CanMove: boolean
}

/**
 * 存放点配置
 * 定义资源的存放规则和位置
 */
@ccclass('StoragePoint')
export class StoragePoint extends Component {
    
    @property({ tooltip: "存放点名称" })
    public storageName: string = "木材仓库";
    
    @property({ tooltip: "是否自动堆叠" })
    public autoStack: boolean = true;
    
    @property({ tooltip: "是否显示容量信息" })
    public showCapacityInfo: boolean = true;

    @property({ tooltip: "容量" })
    public capacity: number = 0;
    
    @property({ tooltip: "数量" })
    public amount: number = 0;

    @property({ type: [Enum(ResourceType)], tooltip: "接受的资源类型（可多选）" })
    public acceptedTypes: ResourceType[] = [];

    @property({ tooltip: "最大显示数量，0表示按实际数量全部显示" })
    public maxDisplayCount: number = 0;

    @property({ tooltip: "层数" })
    public layers: number = 10;

    @property({ tooltip: "层高" })
    public layerHeight: number = 0.2;
    
    @property({ tooltip: "每行数量" })
    public resourcePerRow: number = 5;
    @property({ tooltip: "每行间距" })
    public resourceRowSpacing: number = 0.2;
    
    @property({ tooltip: "每列数量" })
    public resourcePerCol: number = 5;

    @property({ tooltip: "每列间距" })
    public resourceColSpacing: number = 0.2;

    @property({ type: Node, tooltip: "堆叠区域节点" })
    public stackAreaNode: Node = null;

    @property({ tooltip: "资源移动动画持续时间（秒）" })
    public moveAnimationDuration: number = 1.0;
    
    @property({ tooltip: "资源消失动画持续时间（秒）" })
    public fadeAnimationDuration: number = 0.5;
    
    @property({ tooltip: "资源移动曲线类型" })
    public moveEasing: string = 'sineOut';
    
    @property({ tooltip: "资源消失曲线类型" })
    public fadeEasing: string = 'sineIn';

    @property({ tooltip: "动画强度系数（1.0为默认，越大效果越明显）", range: [0.5, 5.0, 0.1] })
    public animationIntensity: number = 1.0;

    @property({ tooltip: "检查偏移" })
    public checkOffset: boolean = false;

    @property
    public audioInterval: number = 0.2;
    private canPlayAudio: boolean = true;

    // @property({ tooltip: "偏移量" })
    private offset: Vec3 = new Vec3(0, 0, -10);
    private offset2: Vec3 = new Vec3(0, -52, -10);

    @property({ type: Node, tooltip: "检查存放点" })
    public checkStoragePoint: Node = null;

    @property
    public isAutoGenerate: boolean = false;
    @property({type: Prefab})
    public autoGeneratePrefab: Prefab = null!;

    @property({type: Node})
    public mutStoragePointNode: Node = null!;
    public mutStoragePoint: StoragePoint = null!;

    @property
    public isAutoCollectFromChildren: boolean = false;

    @property({ tooltip: "是否启用满载检测" })
    public enableFullCheck: boolean = false;

    @property({ tooltip: "满载检测间隔（秒）", visible() { return this.enableFullCheck; } })
    public fullCheckInterval: number = 1.0;

    @property({ tooltip: "贝塞尔曲线高度", group: { name: "转换配置", id: "2" } })
    public bezierHeight: number = 1.5;

    // 满载回调事件
    public onFullCallback: (() => void) | null = null;
    public onNotFullCallback: (() => void) | null = null;

    // 满载检测私有属性
    private _fullCheckTimer: number = 0;
    private _wasFull: boolean = false;

    public get layer(): number {
        return Math.floor(this.amount / (this.resourcePerRow * this.resourcePerCol)) * this.layerHeight;
    }

    public get hasResource(): boolean {
        return this.amount > 0;
    }

    /**
     * 检查是否已满载
     */
    public get isFull(): boolean {
        return this.capacity > 0 && this.amount >= this.capacity;
    }
    
    private resourceDic: Map<number, PosData> = new Map<number, PosData>();
    private removedDic: Map<number, PosData> = new Map<number, PosData>();
    
    protected onLoad(): void {
        if(this.stackAreaNode == null) {
            this.stackAreaNode = this.node;
        }

        if(this.isAutoGenerate)
            this.autoGenerate();

        if(this.mutStoragePointNode)
            this.mutStoragePoint = this.mutStoragePointNode.getComponent(StoragePoint);
        
    }

    protected start(): void {
        this.autoCollectFromChildren();
    }

    protected update(deltaTime: number): void {
        // 满载检测
        if (this.enableFullCheck) {
            this._fullCheckTimer += deltaTime;
            if (this._fullCheckTimer >= this.fullCheckInterval) {
                this._fullCheckTimer = 0;
                this.checkFullStatus();

            }
        }
    }

    /**
     * 检测满载状态并触发回调
     */
    private checkFullStatus(): void {

        if(this.isFull)
            MaxTip.showMaxTip();
        
        return;
        const currentlyFull = this.isFull;
        // MaxTip.showMaxTip();
        // 状态变化时触发回调
        if (currentlyFull !== this._wasFull) {
            if (currentlyFull) {
                console.log(`[StoragePoint] ${this.storageName} 已满载`);
                this.onFullCallback?.();
                MaxTip.showMaxTip();
            } else {
                console.log(`[StoragePoint] ${this.storageName} 不再满载`);
                this.onNotFullCallback?.();
            }
            this._wasFull = currentlyFull;
        }
    }

    private getEffectiveDisplayCountLimit(): number {
        return this.maxDisplayCount > 0 ? this.maxDisplayCount : Number.MAX_SAFE_INTEGER;
    }

    private shouldDisplayIndex(index: number): boolean {
        return index < this.getEffectiveDisplayCountLimit();
    }

    private getDisplayStackIndex(index: number): number {
        if (this.maxDisplayCount > 0) {
            return Math.max(0, Math.min(index, this.maxDisplayCount - 1));
        }

        return Math.max(index, 0);
    }

    private getTopVisibleIndex(): number {
        return this.getDisplayStackIndex(this.amount - 1);
    }

    private getStoredResourceObj(): ResourceObj | null {
        for (const posData of this.resourceDic.values()) {
            const resource = posData?.Node?.getComponent(ResourceObj);
            if (resource) {
                return resource;
            }
        }

        return this.stackAreaNode?.getComponentInChildren(ResourceObj) ?? null;
    }

    private getSortedResourceKeys(): number[] {
        const resourceKeys = Array.from(this.resourceDic.keys());
        resourceKeys.sort((a, b) => a - b);
        return resourceKeys;
    }

    private getNextStorageIndex(): number {
        if (this.removedDic.size <= 0) {
            return this.amount;
        }

        const removedKeys = Array.from(this.removedDic.keys());
        removedKeys.sort((a, b) => a - b);

        const index = removedKeys[0];
        this.removedDic.delete(index);
        return index;
    }

    private hideOverflowResource(resource: Node, index: number): void {
        if (!resource) {
            return;
        }

        const hiddenIndex = this.getDisplayStackIndex(index);

        resource.setParent(this.stackAreaNode, false);
        resource.setPosition(this.calculateStackPosition(hiddenIndex, resource));
        resource.setScale(1, 1, 1);
        resource.active = false;
    }

    private hideOverflowResourceAfterAnimation(resource: Node, index: number): void {
        const reData = this.resourceDic.get(index);
        if (reData) {
            reData.CanMove = true;
        }

        this.hideOverflowResource(resource, index);
    }

    private prepareResourceForRemoval(resource: Node, index: number): void {
        if (!resource) {
            return;
        }

        Tween.stopAllByTarget(resource);
        resource.active = true;
        resource.setScale(1, 1, 1);

        if (this.maxDisplayCount > 0 && index >= this.maxDisplayCount) {
            resource.setParent(this.stackAreaNode, false);
            resource.setPosition(this.calculateStackPosition(this.getTopVisibleIndex(), resource));
            resource.rotation = new Quat(0, 0, 0, 1);
        }
    }

    private takeResourceFromStorage(animationType: number = 1): Node | null {
        if (this.resourceDic.size > 0) {
            const resourceKeys = this.getSortedResourceKeys();

            for (let i = resourceKeys.length - 1; i >= 0; i--) {
                const index = resourceKeys[i];
                const posData = this.resourceDic.get(index);

                if (!posData) {
                    continue;
                }

                if ((animationType == 4 || animationType == 7) && !posData.CanMove) {
                    continue;
                }

                const resource = posData.Node;
                this.resourceDic.delete(index);
                this.removedDic.set(index, posData);
                this.amount--;
                this.prepareResourceForRemoval(resource, index);
                return resource;
            }

            return null;
        }

        if (this.stackAreaNode.children.length <= 0) {
            return null;
        }

        const resource = this.stackAreaNode.children[this.stackAreaNode.children.length - 1];
        this.amount--;
        resource.active = true;
        return resource;
    }

    public get resourceType(): ResourceType[] {
        if(!this.resourceDic || this.resourceDic.size == 0)
            return this.acceptedTypes;
        const resource = this.getStoredResourceObj();
        if(resource == null)
            return this.acceptedTypes;
        return [resource.type];
    }

    public get resourceType2(): ResourceType[] {
        if(this.resourceDic.size == 0 || this.amount == 0 || this.stackAreaNode.children.length == 0)
            return [ResourceType.NONE];
        const resource = this.getStoredResourceObj();
        if(resource == null)
            return [ResourceType.NONE];
        return [resource.type];
    }
    
    /**
     * 检查是否接受指定类型的资源（支持多选类型）
     */
    public acceptsResourceType(resourceType: number): boolean {
        return this.acceptedTypes.indexOf(resourceType) !== -1;
    }
    
    /**
     * 检查两个存储点是否有共同接受的资源类型
     */
    public hasCommonTypeWith(target: StoragePoint): boolean {
        return this.resourceType.some(type => target.resourceType.indexOf(type) !== -1);
    }
    
    /**
     * 检查是否有足够空间
     */
    public hasSpace(requiredCapacity: number): boolean {
        return this.amount + requiredCapacity <= this.capacity;
    }
    
    /**
     * 获取可用空间
     */
    public getAvailableSpace(): number {
        return this.capacity - this.amount;
    }
    
    /**
     * 计算单个资源的存放位置
     */
    private calculateStackPosition(index: number, resource: Node): Vec3 {

        const resourcePerLayer = this.resourcePerRow * this.resourcePerCol;
        var layer = Math.floor(index / resourcePerLayer);
        const posInLayer = index % resourcePerLayer;
        
        // 计算网格中的行列位置
        var row = Math.floor(posInLayer / this.resourcePerRow);
        var col = posInLayer % this.resourcePerRow; 
        
        // 计算实际位置（居中排列）
        const x = (col - 1) * this.resourceRowSpacing;
        const z = (row - 1) * this.resourceColSpacing;
        const y = layer * this.layerHeight;
        
        return new Vec3(x, y, z);
    }

    public addResoruceNormal(resource: Node){
        var index = this.getNextStorageIndex();
        const shouldDisplay = this.shouldDisplayIndex(index);
        const position = this.calculateStackPosition(this.getDisplayStackIndex(index), resource);

        // 设置父节点和位置
        resource.setParent(this.node);
        resource.setPosition(position);

        this.resourceDic.set(index, {
            pos: position,
            Node: resource,
            CanMove: shouldDisplay ? false : true
        });

        if (shouldDisplay) {
            resource.active = true;
            this.scheduleOnce(() => {
                const reData = this.resourceDic.get(index);
                if(reData) reData.CanMove = true;
            }, 0.05);
        } else {
            this.hideOverflowResource(resource, index);
        }

        this.amount++;
    }
    /**
     * 添加资源到存放点
     */
    public addResource(resource: Node, animationType: number = 1, rotation: Vec3 = Vec3.ZERO, removeFromParent: boolean = true): boolean {
        if(resource == null) return false;

        if (!this.hasSpace(1)) {
            // console.warn(`存放点 ${this.storageName} 空间不足`);
            resource.destroy();
            // PoolObject.instance.recycleNode(resource, 3);
            return false;
        }

        if(this.checkOffset && this.checkStoragePoint != null) {
            this.checkStoragePoint.setPosition(this.offset2);
            // this.checkStoragePoint.setPosition(new Vec3(-0.4, -0.42, -0.38));
            // this.checkStoragePoint.setRotationFromEuler(new Vec3(19.2, -5.9, 3));
            //this.checkStoragePoint.setPosition(new Vec3(0.2, -0.4, 0.58));
        }

        let index = this.getNextStorageIndex();
        
        const position = this.calculateStackPosition(this.getDisplayStackIndex(index), resource);
        const shouldDisplay = this.shouldDisplayIndex(index);

        this.resourceDic.set(index, {
            pos: position,
            Node: resource,
            CanMove: shouldDisplay ? ((animationType == 4 || animationType == 7) ? false : true) : true
        });

        Tween.stopAllByTarget(resource);
        resource.setParent(this.stackAreaNode, true);

        if (!shouldDisplay) {
            this.amount++;

            if(animationType == 0){
                resource.setPosition(position);
                this.hideOverflowResource(resource, index);
            }
            else if(animationType == 1) {
                resource.setPosition(position);
                ResourceManager.playAddAnimation(resource, () => {
                    this.hideOverflowResourceAfterAnimation(resource, index);
                });
            } else if(animationType == 2) {
                ResourceManager.playAddAnimation2(resource, position, this.stackAreaNode, () => {
                    this.hideOverflowResourceAfterAnimation(resource, index);
                });
            }
            else if(animationType == 3) {
                ResourceManager.playAddAnimation3(resource, position, this.stackAreaNode, () => {
                    this.hideOverflowResourceAfterAnimation(resource, index);
                });
            }
            else if(animationType == 4) {
                ResourceManager.playAddAnimation4(resource, position, this.stackAreaNode, rotation, () => {
                    this.hideOverflowResourceAfterAnimation(resource, index);
                }, this.bezierHeight);
            }
            else if(animationType == 6) {
                ResourceManager.playAddAnimation6(resource, position, rotation, () => {
                    this.hideOverflowResourceAfterAnimation(resource, index);
                });
            }
            else if(animationType == 7) {
                ResourceManager.playAddAnimation7(resource, position, this.stackAreaNode, rotation, () => {
                    this.hideOverflowResourceAfterAnimation(resource, index);
                }, this.bezierHeight);
            }
            else {
                resource.setPosition(position);
                this.hideOverflowResource(resource, index);
            }

            if(this.node.name == "CoinBackpack"){
                GameManager.inst.addCoin(1);
            }
            return true;
        }

        resource.active = true;

        tween(resource)
        .to(0.2, { scale: new Vec3(1,1,1)}, {easing: 'bounceOut'})
        .start();

        if(animationType == 0){
            resource.setPosition(position);
        }
        else if(animationType == 1) {
            resource.setPosition(position);
            ResourceManager.playAddAnimation(resource);
            
        } else if(animationType == 2) {
            ResourceManager.playAddAnimation2(resource, position, this.stackAreaNode, () => {
            });
        }
        else if(animationType == 3) {
            ResourceManager.playAddAnimation3(resource, position, this.stackAreaNode, () => {
            });
        }
        else if(animationType == 4) {
            ResourceManager.playAddAnimation4(resource, position, this.stackAreaNode, rotation, () => {
                const reData = this.resourceDic.get(index);
                if(reData) reData.CanMove = true;
            });
        }
        else if(animationType == 7) {
            ResourceManager.playAddAnimation7(resource, position, this.stackAreaNode, rotation, () => {
                const reData = this.resourceDic.get(index);
                if(reData) reData.CanMove = true;
            }, this.bezierHeight);
        }
        else if(animationType == 6) {
            ResourceManager.playAddAnimation6(resource, position, rotation, () => {
                const reData = this.resourceDic.get(index);
                if(reData) reData.CanMove = true;
            });
        }

        this.amount++;

        if(this.node.name == "CoinBackpack"){
            GameManager.inst.addCoin(1);
        }
        return true;
    }

     /**
     * 从存放点移除资源
     */
     public removeResource(animationType: number = 1): Node {
        if (this.amount < 1) {

            if(this.checkOffset && this.checkStoragePoint != null) {
                this.checkStoragePoint.setPosition(this.offset);
                // this.checkStoragePoint.setRotationFromEuler(new Vec3(9.1, -1.7, 0));
            }

            console.warn(`存放点 ${this.storageName} 资源不足`);
            return null;
        }

        const resource = this.takeResourceFromStorage(animationType);

        if(this.amount < 1)
        {
            if(this.checkOffset && this.checkStoragePoint != null) {
                this.checkStoragePoint.setPosition(this.offset);
                // this.checkStoragePoint.setRotationFromEuler(new Vec3(9.1, -1.7, 0));
            }
        }
        // console.log(`存放点 ${this.storageName} 移除资源: x1`);
        return resource;
    }
    
    /**
     * 播放资源移动动画
     * @param resource 资源节点
     * @param targetPosition 目标位置
     * @param onComplete 完成回调
     */
    private playResourceMoveAnimation(resource: Node, targetPosition: Vec3, onComplete?: () => void, height?: number): void {
        if (!resource) {
            if (onComplete) onComplete();
            return;
        }

        // 起点：物体当前位置
        const startPosition = resource.worldPosition.clone();
        
        // 随机选择左边或右边作为抛射方向
        const throwSide = Math.random() > 0.5 ? 1 : -1;
        
        // 计算投掷控制点（大幅偏移到左边或右边）
        const controlPoint = new Vec3();
        
        // 计算基础方向
        const direction = new Vec3();
        Vec3.subtract(direction, targetPosition, startPosition);
        const perpendicular = new Vec3(-direction.z, 0, direction.x);
        Vec3.normalize(perpendicular, perpendicular);
        
        const distance = Vec3.distance(startPosition, targetPosition);
        
        // 控制点位置：取起点和终点的中点
        const controlPointProgress = 0.5;
        Vec3.lerp(controlPoint, startPosition, targetPosition, controlPointProgress);
        
        // 大幅度左右偏移 (使用强度系数放大)
        const sideOffset = distance * 0.2;
        Vec3.scaleAndAdd(controlPoint, controlPoint, perpendicular, throwSide * sideOffset);
        
        // 高度偏移：至少使用传入高度，同时保证距离越远弧线越高
        const heightOffset = Math.max(height ?? (2 * this.animationIntensity), distance * 0.6);
        controlPoint.y += 20;//heightOffset;
        
        // 动画参数
        const duration = 0.5;
        const startTime = Date.now();
        const flightDuration = duration;
        
        // 旋转参数（使用强度系数放大旋转速度）
        const rotationDirection = throwSide; // 与抛射方向相同
        const rotationSpeed = 180 * this.animationIntensity; // 使用强度系数
        
        const apexDenominator = startPosition.y - 2 * controlPoint.y + targetPosition.y;
        let apexT = 0.5;
        if (Math.abs(apexDenominator) > 1e-6) {
            apexT = (startPosition.y - controlPoint.y) / apexDenominator;
        }
        apexT = Math.max(0.15, Math.min(apexT, 0.85));

        const ascendSpan = Math.max(0.01, apexT);
        const descendSpan = Math.max(0.01, 1 - apexT);
        const ascendExponent = 1.8;
        const descendExponent = 1.8;

        const getDiveProgress = (progress: number) => {
            const clamped = Math.max(0, Math.min(progress, 1));

            if (clamped <= apexT) {
                const phase = clamped / ascendSpan;
                const eased = 1 - Math.pow(1 - phase, ascendExponent);
                return apexT * eased;
            }

            const phase = (clamped - apexT) / descendSpan;
            const eased = Math.pow(phase, descendExponent);
            return apexT + (1 - apexT) * eased;
        };

        const updateBezier = () => {
            const elapsed = (Date.now() - startTime) / 1000;
            const progress = Math.min(elapsed / flightDuration, 1.0);
            const t = getDiveProgress(progress);

            if (progress >= 1.0) {
                resource.setWorldPosition(targetPosition);
                resource.rotation = new Quat(0, 0, 0, 1);

                resource.destroy();
                if (onComplete) onComplete();
                return;
            }
            
            // 2阶贝塞尔曲线计算
            const oneMinusT = 1 - t;
            const currentPos = new Vec3(
                oneMinusT * oneMinusT * startPosition.x + 2 * oneMinusT * t * controlPoint.x + t * t * targetPosition.x,
                oneMinusT * oneMinusT * startPosition.y + 2 * oneMinusT * t * controlPoint.y + t * t * targetPosition.y,
                oneMinusT * oneMinusT * startPosition.z + 2 * oneMinusT * t * controlPoint.z + t * t * targetPosition.z
            );

            resource?.setWorldPosition(currentPos);
            
            // 快速旋转动画
            const currentAngle = rotationDirection * rotationSpeed * t;
            resource.setRotationFromEuler(0, currentAngle,  0);//currentAngle);
            
            requestAnimationFrame(updateBezier);
        };
        
        updateBezier();
    }

    /**
     * 播放资源移动动画（带弹跳效果）
     * @param resource 资源节点
     * @param targetPosition 目标位置
     * @param onComplete 完成回调
     */
    private playResourceMoveAnimationWithBounce(resource: Node, targetPosition: Vec3, onComplete?: () => void): void {
        if (!resource) {
            if (onComplete) onComplete();
            return;
        }

        // 记录原始位置和缩放
        const originalPosition = resource.position.clone();
        const originalScale = resource.scale.clone();
        
        // 计算抛物线最高点
        const distance = Vec3.distance(originalPosition, targetPosition);
        const midPoint = new Vec3();
        Vec3.lerp(midPoint, originalPosition, targetPosition, 0.5);
        midPoint.y += 2;// distance * 0.4; // 抛物线最高点

        // console.log('playResourceMoveAnimationWithBounce', targetPosition);
        
        // 创建带弹跳的抛物线移动动画
        const moveTween = tween(resource)
            .to(this.moveAnimationDuration * 0.5, {
                worldPosition: midPoint
            }, {
                easing: 'sineOut'
            })
            .to(this.moveAnimationDuration * 0.3, {
                worldPosition: new Vec3(targetPosition.x, targetPosition.y + distance * 0.1, targetPosition.z)
            }, {
                easing: 'sineIn'
            })
            .to(this.moveAnimationDuration * 0.1, {
                worldPosition: targetPosition
            }, {
                easing: 'bounceOut'
            })
            .call(() => {
                resource.destroy();
                if (onComplete) onComplete();
            })
            .start();
    }

    /**
     * 播放资源移动动画（带旋转效果）
     * @param resource 资源节点
     * @param targetPosition 目标位置
     * @param onComplete 完成回调
     */
    private playResourceMoveAnimationWithRotation(resource: Node, targetPosition: Vec3, onComplete?: () => void): void {
        if (!resource) {
            if (onComplete) onComplete();
            return;
        }

        // 记录原始位置、缩放和旋转
        const originalPosition = resource.position.clone();
        const originalScale = resource.scale.clone();
        const originalRotation = resource.eulerAngles.clone();
        
        // 计算抛物线最高点
        const distance = Vec3.distance(originalPosition, targetPosition);
        const midPoint = new Vec3();
        Vec3.lerp(midPoint, originalPosition, targetPosition, 0.5);
        midPoint.y += distance * 0.35;
        
        // 计算旋转角度（根据移动方向）
        const moveDirection = new Vec3();
        Vec3.subtract(moveDirection, targetPosition, originalPosition);
        const rotationAngle = Math.atan2(moveDirection.z, moveDirection.x) * 180 / Math.PI;
        
        // 创建带旋转的抛物线移动动画
        const moveTween = tween(resource)
            .parallel(
                tween(resource)
                    .to(this.moveAnimationDuration * 0.6, {
                        position: midPoint
                    }, {
                        easing: 'sineOut'
                    })
                    .to(this.moveAnimationDuration * 0.4, {
                        position: targetPosition
                    }, {
                        easing: 'sineIn'
                    }),
                tween(resource)
                    .to(this.moveAnimationDuration, {
                        eulerAngles: new Vec3(0, rotationAngle + 360, 0)
                    }, {
                        easing: 'linear'
                    })
            )
            .call(() => {
                resource.destroy();
                if (onComplete) onComplete();
            })
            .start();
    }

    /**
     * 播放资源移动动画（贝塞尔曲线效果，类似 ResourceManager.playAddAnimation4）
     * @param resource 资源节点
     * @param targetPosition 目标位置
     * @param onComplete 完成回调
     */
    private playResourceMoveAnimationBezier(resource: Node, targetPosition: Vec3, rotation: Vec3, onComplete?: () => void): void {
         // 起点：物体当前位置
        const startPosition = resource.position.clone();
        
        // 控制点：起点和终点中间，向上和侧向偏移
        const controlPoint = new Vec3();
        Vec3.lerp(controlPoint, startPosition, targetPosition, 0.5);
        
        const distance = Vec3.distance(startPosition, targetPosition);
        controlPoint.y += Math.max(1.5, distance * 0.6); // 向上偏移
        
        // 侧向偏移（可选）
        const direction = new Vec3();
        Vec3.subtract(direction, targetPosition, startPosition);
        const perpendicular = new Vec3(-direction.z, 0, direction.x);
        Vec3.normalize(perpendicular, perpendicular);
        Vec3.scaleAndAdd(controlPoint, controlPoint, perpendicular, distance * 0.2);
        
        // 贝塞尔曲线动画
        const duration = 0.3;
        const startTime = Date.now();
        
        const updateBezier = () => {
            const elapsed = (Date.now() - startTime) / 1000;
            let t = Math.min(elapsed / duration, 1.0);
            
            if (t >= 1.0) {
                
                resource.setPosition(targetPosition);
                resource.rotation = new Quat(0, 0, 0, 1);

                tween(resource)
                .to(0.1, { scale: new Vec3(1.17, 1.17, 1.17)}, {easing: 'bounceOut'})
                .to(0.2, { scale: new Vec3(1.0, 1.0, 1.0)}, {easing: 'bounceOut'})
                .call(() => {
                    onComplete?.();
                })
                .start();
                
                // var sp = stackAreaNode.getComponent(StoragePoint);
                // if(sp == null)
                //     sp = stackAreaNode.parent.getComponent(StoragePoint);
                // sp?.playAudio();

                // var audioSource = stackAreaNode.getComponent(AudioSource);
                // if(audioSource != null) {
                //     audioSource.playOneShot(audioSource.clip);
                // }
                return;
            }
            
            const oneMinusT = 1 - t;
            const currentPos = new Vec3(
                oneMinusT * oneMinusT * startPosition.x + 2 * oneMinusT * t * controlPoint.x + t * t * targetPosition.x,
                oneMinusT * oneMinusT * startPosition.y + 2 * oneMinusT * t * controlPoint.y + t * t * targetPosition.y,
                oneMinusT * oneMinusT * startPosition.z + 2 * oneMinusT * t * controlPoint.z + t * t * targetPosition.z
            );
            
            resource.setPosition(currentPos);
            
            // 旋转动画
            //const currentAngle = 360 * t;
            var anglex = rotation.x * t;
            var angley = rotation.y * t;
            var anglez = rotation.z * t;
            resource.setRotationFromEuler(anglex, angley, anglez);
            
            requestAnimationFrame(updateBezier);
        };
        updateBezier();
    }

    /**
     * 播放资源移动动画（简单抛物线效果）
     * @param resource 资源节点
     * @param targetPosition 目标位置
     * @param onComplete 完成回调
     */
    private playResourceMoveAnimationSimpleParabola(resource: Node, targetPosition: Vec3, onComplete?: () => void): void {
        if (!resource) {
            if (onComplete) onComplete();
            return;
        }

        // 起点：物体当前世界位置
        const startPosition = resource.worldPosition.clone();
        
        // 计算抛物线顶点（中间点）
        const distance = Vec3.distance(startPosition, targetPosition);
        const midPoint = new Vec3();
        Vec3.lerp(midPoint, startPosition, targetPosition, 0.5);
        // 顶点高度：取起点和终点中较高者 + 额外高度
        midPoint.y = Math.max(startPosition.y, targetPosition.y) + Math.max(1.5, distance * 0.4) * this.animationIntensity;
        
        // 动画时长
        const totalDuration = this.moveAnimationDuration;
        
        // 两段式抛物线：上升到顶点，下降到终点
        tween(resource)
            // 第一段：上升到顶点
            .to(totalDuration * 0.5, { worldPosition: midPoint }, { easing: 'sineOut' })
            // 第二段：下降到终点
            .to(totalDuration * 0.5, { worldPosition: targetPosition }, { easing: 'sineIn' })
            .call(() => {
                resource.destroy();
                if (onComplete) onComplete();
            })
            .start();
    }

    public removeResourceWithAnimation(
        targetPosition: Vec3, 
        animationType: 'parabola' | 'bounce' | 'rotation' | 'bezier' | 'simple_parabola' = 'parabola',
        onComplete?: () => void,
        height?: number
    ): Node {
        if (this.amount < 1) {
            console.warn(`存放点 ${this.storageName} 资源不足`);
            if (onComplete) onComplete();
            return null;
        }
        
        const resource = this.takeResourceFromStorage(1);
        if (!resource) {
            if (onComplete) onComplete();
            return null;
        }

        if(this.amount < 1)
        {
            if(this.checkOffset && this.checkStoragePoint != null) {
                this.checkStoragePoint.setPosition(this.offset);
                // this.checkStoragePoint.setRotationFromEuler(new Vec3(9.1, -1.7, 0));
            }
        }

        
        // console.log(`存放点 ${this.storageName} 移除资源: x1`);
        
        // 根据动画类型选择不同的动画方法
        switch (animationType) {
            case 'bounce':
                this.playResourceMoveAnimationWithBounce(resource, targetPosition, onComplete);
                break;
            case 'rotation':
                this.playResourceMoveAnimationWithRotation(resource, targetPosition, onComplete);
                break;
            case 'bezier':
                this.playResourceMoveAnimationBezier(resource, targetPosition, resource.eulerAngles, onComplete);
                break;
            case 'simple_parabola':
                this.playResourceMoveAnimationSimpleParabola(resource, targetPosition, onComplete);
                break;
            case 'parabola':
            default:
                this.playResourceMoveAnimation(resource, targetPosition, onComplete, height);
                break;
        }
        
        return resource;
    }

    public clearStorage(): void {
        this.resourceDic.clear();
        this.removedDic.clear();
        this.amount = 0;
        this.stackAreaNode.removeAllChildren();
    }

    public playAudio(): void{
        if(this.canPlayAudio == false) return;
        this.canPlayAudio = false;
        var audioSource = this.node.getComponent(AudioSource);
        if(audioSource != null) {
            audioSource.playOneShot(audioSource.clip);
            this.scheduleOnce(() => {
                this.canPlayAudio = true;
            }, this.audioInterval);
        }
    }

    private autoGenerate(){

        for(let i = 0; i < 10; i++){
            const coin = instantiate(this.autoGeneratePrefab);
            this.addResoruceNormal(coin);
        }
    }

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
        
        // console.log(`金币 ${index}: 第${layer}层, 第${row}行, 第${column}列 → 位置(${position.x.toFixed(2)}, ${position.y.toFixed(2)}, ${position.z.toFixed(2)})`);
        
        return position;
    }

    private autoCollectFromChildren(): void {
        if(!this.isAutoCollectFromChildren) return;
        const children = this.node.children;

        for (const child of children) {
            // const resource = child.getComponent();
            if (child != null) {
                const index = this.amount;
                const shouldDisplay = this.shouldDisplayIndex(index);

                this.resourceDic.set(index, {
                    pos: child.position,
                    Node: child,
                    CanMove: true
                });

                child.active = shouldDisplay;
                this.amount++;
            }
        }
    }

}
