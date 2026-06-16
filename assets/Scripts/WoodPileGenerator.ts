import { _decorator, Component, Node, Prefab, instantiate, Vec3 } from 'cc';
const { ccclass, property } = _decorator;

/**
 * 木材堆叠生成器
 * 用于在指定区域内生成大量随机堆叠的木材
 */
@ccclass('WoodPileGenerator')
export class WoodPileGenerator extends Component {
    
    @property({
        tooltip: '红木材预制件引用（如果为空，将使用当前节点作为模板）'
    })
    woodPrefab: Prefab = null!; // 红木材预制件引用

    @property({
        type: [Prefab],
        tooltip: '随机木材预制件列表；配置后会像披萨一样从多个模板里随机生成'
    })
    woodPrefabs: Prefab[] = [];
    
    @property({
        tooltip: '是否使用当前节点作为模板（绑定在红木材节点上时启用）'
    })
    useCurrentNodeAsTemplate: boolean = false;

    @property({
        type: [Node],
        tooltip: '随机生成区域四角点；配置4个点时优先使用四点包围范围'
    })
    spawnAreaPoints: Node[] = [];
    
    @property({
        tooltip: '生成区域长度（X轴方向）'
    })
    areaLength: number = 10;
    
    @property({
        tooltip: '生成区域宽度（Z轴方向）'
    })
    areaWidth: number = 10;
    
    @property({
        tooltip: '木材数量'
    })
    woodCount: number = 200; // 降低默认数量
    
    @property({
        tooltip: '最大堆叠高度'
    })
    maxHeight: number = 3;
    
    @property({
        tooltip: '木材尺寸（用于碰撞检测）'
    })
    woodSize: Vec3 = new Vec3(0.5, 0.5, 1.0);
    
    @property({
        tooltip: '是否启用物理堆叠（使用物理引擎）'
    })
    usePhysics: boolean = false;
    
    @property({
        tooltip: '生成时是否随机旋转（建议开启，模拟杂乱堆叠）'
    })
    randomRotation: boolean = true; // 默认开启，模拟图片中的杂乱效果
    
    @property({
        tooltip: '旋转角度范围（度）'
    })
    rotationRange: number = 360;
    
    @property({
        tooltip: '堆叠密度（0-1，值越大越密集）'
    })
    density: number = 0.65; // 降低默认密度，避免过度密集
    
    @property({
        tooltip: '高度变化幅度（增加随机性）'
    })
    heightVariation: number = 0.2; // 减少高度变化，让堆叠更自然
    
    private woodNodes: Node[] = []; // 存储生成的木材节点
    private heightMap: Map<string, number> = new Map(); // 高度映射表，用于非物理堆叠
    private woodPositions: Vec3[] = []; // 存储所有木材的位置，用于更精确的碰撞检测
    private isGenerating: boolean = false; // 防止重复生成的标志
    private generateBatchCallback: Function | null = null; // 存储批次生成回调，用于取消
    
    onLoad() {
        console.log('WoodPileGenerator 组件已加载');
    }
    
    start() {
        console.log('WoodPileGenerator start 方法执行');
        // 先清空，防止重复生成
        // 注意：这里只清空节点，不重置 isGenerating 标志（由 generateWoodPile 管理）
        this.unscheduleAllCallbacks();
        const nodesToDestroy = [...this.woodNodes];
        nodesToDestroy.forEach(node => {
            if (node && node.isValid && node !== this.node) {
                node.destroy();
            }
        });
        this.woodNodes = [];
        this.woodPositions = [];
        this.heightMap.clear();
        this.generateBatchCallback = null;
        
        // 延迟一帧执行，确保场景完全加载
        this.scheduleOnce(() => {
            this.generateWoodPile();
        }, 0.1);
    }
    
    onDestroy() {
        // 组件销毁时清空所有木材
        this.clearWoodPile();
    }
    
    /**
     * 生成木材堆
     */
    generateWoodPile() {
        // 防止重复生成
        if (this.isGenerating) {
            console.warn('⚠️ 木材生成正在进行中，跳过本次调用');
            return;
        }
        
        // 获取节点世界位置作为生成中心，便于四角点来自不同父节点。
        const nodePos = this.node.worldPosition.clone();
        
        console.log('开始生成木材堆...');
        console.log('woodPrefab:', this.woodPrefab);
        console.log('useCurrentNodeAsTemplate:', this.useCurrentNodeAsTemplate);
        console.log('woodCount:', this.woodCount);
        console.log('节点世界位置:', nodePos);
        console.log('节点世界位置:', this.node.worldPosition);
        
        // 如果没有设置预制件，且启用了使用当前节点作为模板，则使用当前节点
        if (!this.hasWoodTemplate()) {
            console.error('❌ 错误：请先设置木材预制件（Wood Prefab）或启用"使用当前节点作为模板"！');
            console.error('方法1：在属性检查器中，将红木材预制件拖拽到 Wood Prefab 字段');
            console.error('方法2：在 Wood Prefabs 列表配置多个木材预制件');
            console.error('方法3：启用 Use Current Node As Template 选项（直接绑定在红木材节点上时使用）');
            return;
        }
        
        // 清空之前的木材
        this.clearWoodPile();

        // 设置生成标志。clearWoodPile 会停止旧生成流程，所以必须在清理后再开启。
        this.isGenerating = true;
        
        // 初始化高度映射
        this.heightMap.clear();
        this.woodPositions = [];
        
        // 根据密度调整实际生成数量
        const actualCount = Math.floor(this.woodCount * this.density);
        
        console.log('开始创建', actualCount, '个木材（密度:', this.density, ')...');
        console.log('生成区域:', this.areaLength, 'x', this.areaWidth);
        
        // 使用随机分布，但使用伪随机数确保每次生成都一样
        // 分批生成，让后面的木材能够堆叠在之前的木材上
        const batchSize = 50;
        let currentBatch = 0;
        let woodIndex = 0;
        
        // 定义批次生成函数
        const generateBatch = () => {
            // 检查是否还在生成状态（防止被取消后继续执行）
            if (!this.isGenerating) {
                console.warn('⚠️ 生成已被取消，停止批次生成');
                return;
            }
            
            const startIdx = currentBatch * batchSize;
            const endIdx = Math.min(startIdx + batchSize, actualCount);
            
            for (let i = startIdx; i < endIdx; i++) {
                this.createWoodRandom(woodIndex, nodePos);
                woodIndex++;
            }
            
            currentBatch++;
            
            if (endIdx < actualCount) {
                // 延迟下一批，让高度映射有时间更新
                // 保存回调引用，以便后续取消
                this.generateBatchCallback = generateBatch;
                this.scheduleOnce(generateBatch, 0.005);
            } else {
                console.log('✅ 木材堆生成完成！共创建', this.woodNodes.length, '个木材');
                // 重置生成标志和回调
                this.isGenerating = false;
                this.generateBatchCallback = null;
            }
        };
        
        // 开始第一批生成
        generateBatch();
    }
    
    /**
     * 生成伪随机数（基于索引，确保每次生成都一样）
     */
    private pseudoRandom(seed: number): number {
        // 使用线性同余生成器
        const a = 1664525;
        const c = 1013904223;
        const m = Math.pow(2, 32);
        return ((seed * a + c) % m) / m;
    }

    private hasWoodTemplate(): boolean {
        return !!this.woodPrefab || this.woodPrefabs.some((prefab) => !!prefab) || this.useCurrentNodeAsTemplate;
    }

    private getRandomWoodPrefab(seed: number): Prefab | null {
        const prefabs = this.woodPrefabs.filter((prefab) => !!prefab);
        if (prefabs.length > 0) {
            const index = Math.floor(this.pseudoRandom(seed) * prefabs.length) % prefabs.length;
            return prefabs[index];
        }

        return this.woodPrefab;
    }

    private getRandomAreaPosition(seedX: number, seedZ: number, centerPos: Vec3): Vec3 {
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
                minX + this.pseudoRandom(seedX) * (maxX - minX),
                averageY,
                minZ + this.pseudoRandom(seedZ) * (maxZ - minZ)
            );
        }

        const randX = this.pseudoRandom(seedX);
        const randZ = this.pseudoRandom(seedZ);

        // 使用更均匀的分布，减少中心偏向
        const centerBias = 0.3;
        const biasX = Math.pow(randX, 1.0 / (1.0 + centerBias));
        const biasZ = Math.pow(randZ, 1.0 / (1.0 + centerBias));

        return new Vec3(
            centerPos.x + (biasX - 0.5) * this.areaLength,
            centerPos.y,
            centerPos.z + (biasZ - 0.5) * this.areaWidth
        );
    }
    
    /**
     * 随机创建木材（杂乱堆叠效果）
     */
    private createWoodRandom(index: number, centerPos: Vec3) {
        // 检查是否还在生成状态（防止被取消后继续创建）
        if (!this.isGenerating) {
            return;
        }
        
        let woodNode: Node;
        
        // 使用伪随机数生成位置和模板（基于索引，确保每次生成都一样）
        const seed1 = index * 12345 + 67890;
        const seed2 = index * 23456 + 78901;
        const seed3 = index * 34567 + 89012;
        const prefabSeed = index * 45678 + 90123;

        const prefab = this.getRandomWoodPrefab(prefabSeed);

        // 如果使用当前节点作为模板
        if (this.useCurrentNodeAsTemplate && !prefab) {
            // 克隆当前节点（第一个木材保留原节点，其他的克隆）
            if (index === 0) {
                // 第一个木材使用当前节点本身
                woodNode = this.node;
            } else {
                // 其他木材克隆当前节点
                woodNode = instantiate(this.node);
            }
        } else if (prefab) {
            // 使用预制件实例化
            woodNode = instantiate(prefab);
        } else {
            console.error('无法创建木材：既没有预制件也没有启用使用当前节点作为模板');
            return;
        }
        
        if (!woodNode) {
            console.error('创建木材节点失败！');
            return;
        }

        const parentNode = this.node.parent || this.node;
        const isCurrentTemplateNode = this.useCurrentNodeAsTemplate && !prefab && index === 0;
        if (!isCurrentTemplateNode) {
            parentNode.addChild(woodNode);
        }
        
        const spawnPos = this.getRandomAreaPosition(seed1, seed2, centerPos);
        const x = spawnPos.x;
        const z = spawnPos.z;
        
        // 计算高度（基于位置的高度映射）
        let y = centerPos.y;
        if (!this.usePhysics) {
            y = this.getHeightAtPosition(x, z, spawnPos);
        }
        
        // 调试信息（仅前几个木材）
        if (index < 5) {
            console.log(`木材 ${index} 位置:`, x, y, z);
        }
        
        // 设置位置
        woodNode.setWorldPosition(x, y, z);
        
        // 随机旋转（各种方向，模拟杂乱的堆叠）
        if (this.randomRotation) {
            // 使用伪随机数生成旋转（确保每次生成都一样）
            const rotSeed1 = seed1 * 111;
            const rotSeed2 = seed2 * 222;
            const rotSeed3 = seed3 * 333;
            
            // 生成各种方向的旋转（水平、垂直、对角线）
            const rotX = (this.pseudoRandom(rotSeed1) - 0.5) * this.rotationRange;
            const rotY = this.pseudoRandom(rotSeed2) * this.rotationRange;
            const rotZ = (this.pseudoRandom(rotSeed3) - 0.5) * this.rotationRange;
            
            woodNode.setRotationFromEuler(rotX, rotY, rotZ);
        } else {
            // 完全不旋转
            woodNode.setRotationFromEuler(0, 0, 0);
        }
        
        this.woodNodes.push(woodNode);
        this.woodPositions.push(new Vec3(x, y, z));
        
        // 更新高度映射
        if (!this.usePhysics) {
            this.updateHeightMap(x, z, y, spawnPos);
        }
    }
    
    /**
     * 检查位置是否被占用（优化版本，只检查附近的木材）
     */
    private isPositionOccupied(x: number, z: number, y: number): boolean {
        const minDistance = Math.min(this.woodSize.x, this.woodSize.z) * 0.8;
        const minDistanceSq = minDistance * minDistance; // 使用平方距离，避免开方运算
        const searchRadius = minDistance * 2; // 搜索半径
        
        // 只检查最近的木材，提高性能
        const maxCheckCount = 20; // 最多检查20个最近的木材
        let checkedCount = 0;
        
        for (const pos of this.woodPositions) {
            // 快速排除：先检查是否在搜索半径内
            const dx = Math.abs(x - pos.x);
            const dz = Math.abs(z - pos.z);
            
            if (dx > searchRadius || dz > searchRadius) {
                continue; // 超出搜索范围，跳过
            }
            
            // 计算平方距离（避免开方运算）
            const distanceSq = dx * dx + dz * dz;
            
            if (distanceSq < minDistanceSq && Math.abs(y - pos.y) < this.woodSize.y * 0.5) {
                return true;
            }
            
            checkedCount++;
            if (checkedCount >= maxCheckCount) {
                break; // 已经检查了足够的木材
            }
        }
        
        return false;
    }
    
    /**
     * 获取指定位置的高度
     */
    private getHeightAtPosition(x: number, z: number, centerPos: Vec3): number {
        const gridSize = 0.2; // 更小的网格，获得更精确的堆叠
        const gridX = Math.floor(x / gridSize);
        const gridZ = Math.floor(z / gridSize);
        
        // 首先检查附近实际木材的位置（优化：只检查最近的木材）
        let maxNearbyHeight = centerPos.y;
        const searchRadius = this.woodSize.z * 1.5;
        const searchRadiusSq = searchRadius * searchRadius;
        const maxCheckCount = 30; // 最多检查30个最近的木材
        let checkedCount = 0;
        
        for (const pos of this.woodPositions) {
            // 快速排除：先检查是否在搜索半径内
            const dx = Math.abs(x - pos.x);
            const dz = Math.abs(z - pos.z);
            
            if (dx > searchRadius || dz > searchRadius) {
                continue; // 超出搜索范围，跳过
            }
            
            // 计算平方距离（避免开方运算）
            const distanceSq = dx * dx + dz * dz;
            
            if (distanceSq < searchRadiusSq) {
                const distance = Math.sqrt(distanceSq);
                // 计算这个木材可能影响的高度
                const influence = 1.0 - (distance / searchRadius);
                const potentialHeight = pos.y + this.woodSize.y * 0.5 * influence;
                maxNearbyHeight = Math.max(maxNearbyHeight, potentialHeight);
            }
            
            checkedCount++;
            if (checkedCount >= maxCheckCount) {
                break; // 已经检查了足够的木材
            }
        }
        
        // 然后检查高度映射表
        let totalHeight = 0;
        let weightSum = 0;
        const mapSearchRadius = 3; // 搜索半径
        
        for (let dx = -mapSearchRadius; dx <= mapSearchRadius; dx++) {
            for (let dz = -mapSearchRadius; dz <= mapSearchRadius; dz++) {
                const checkKey = `${gridX + dx}_${gridZ + dz}`;
                const height = this.heightMap.get(checkKey) || centerPos.y;
                
                // 计算距离权重（距离越近权重越大）
                const distance = Math.sqrt(dx * dx + dz * dz);
                const weight = distance < 0.1 ? 1.0 : 1.0 / (1.0 + distance * 0.3);
                
                totalHeight += height * weight;
                weightSum += weight;
            }
        }
        
        const avgMapHeight = weightSum > 0 ? totalHeight / weightSum : centerPos.y;
        
        // 取两者中的较大值，确保堆叠效果
        const baseHeight = Math.max(maxNearbyHeight, avgMapHeight);
        
        // 添加随机高度变化，模拟真实的堆叠效果
        const randomOffset = (Math.random() - 0.5) * this.heightVariation;
        const newHeight = baseHeight + this.woodSize.y * 0.5 + randomOffset;
        
        // 限制最大高度
        return Math.min(newHeight, centerPos.y + this.maxHeight);
    }
    
    /**
     * 更新高度映射表
     */
    private updateHeightMap(x: number, z: number, y: number, centerPos: Vec3): void {
        const gridSize = 0.2; // 与getHeightAtPosition保持一致
        const gridX = Math.floor(x / gridSize);
        const gridZ = Math.floor(z / gridSize);
        
        // 更新周围多个网格，使堆叠更自然
        const updateRadius = 2; // 增加影响半径
        for (let dx = -updateRadius; dx <= updateRadius; dx++) {
            for (let dz = -updateRadius; dz <= updateRadius; dz++) {
                const key = `${gridX + dx}_${gridZ + dz}`;
                const currentHeight = this.heightMap.get(key) || centerPos.y;
                
                // 根据距离计算影响高度，使用更平滑的衰减
                const distance = Math.sqrt(dx * dx + dz * dz);
                const influence = Math.max(0, 1.0 - distance / (updateRadius + 1));
                
                // 考虑木材的实际高度和旋转影响
                const woodHeight = this.woodSize.y * 0.5 * influence;
                const newHeight = y + woodHeight;
                
                // 限制最大高度，但允许更高的堆叠
                if (newHeight <= centerPos.y + this.maxHeight * 1.2) {
                    this.heightMap.set(key, Math.max(currentHeight, newHeight));
                }
            }
        }
    }
    
    /**
     * 清空所有木材
     */
    clearWoodPile() {
        console.log('清空之前的木材，当前数量:', this.woodNodes.length);
        
        // 先停止生成（设置标志，让批次生成函数自己停止）
        this.isGenerating = false;
        
        // 取消所有延迟调用，防止继续生成
        this.unscheduleAllCallbacks();
        this.generateBatchCallback = null;
        
        // 清空所有生成的木材节点
        const nodesToDestroy = [...this.woodNodes]; // 创建副本，避免在遍历时修改数组
        let destroyedCount = 0;
        
        nodesToDestroy.forEach(node => {
            // 如果使用当前节点作为模板，不要删除当前节点本身
            if (node && node.isValid && node !== this.node) {
                try {
                    node.destroy();
                    destroyedCount++;
                } catch (e) {
                    console.warn('销毁节点时出错:', e);
                }
            }
        });
        
        // 如果使用当前节点作为模板，还需要清理当前节点的子节点
        if (this.useCurrentNodeAsTemplate && !this.woodPrefab) {
            const children = this.node.children.slice(); // 创建副本
            children.forEach(child => {
                if (child && child.isValid) {
                    try {
                        child.destroy();
                        destroyedCount++;
                    } catch (e) {
                        console.warn('销毁子节点时出错:', e);
                    }
                }
            });
        } else {
            // 如果不是使用当前节点作为模板，清理当前节点的所有子节点（可能是之前生成的木材）
            const children = this.node.children.slice();
            children.forEach(child => {
                if (child && child.isValid) {
                    try {
                        child.destroy();
                        destroyedCount++;
                    } catch (e) {
                        console.warn('销毁子节点时出错:', e);
                    }
                }
            });
        }
        
        this.woodNodes = [];
        this.woodPositions = [];
        this.heightMap.clear();
        
        console.log('清空完成，销毁了', destroyedCount, '个节点');
    }
    
    /**
     * 重新生成（可在编辑器中调用）
     */
    regenerate() {
        console.log('手动触发重新生成木材堆');
        this.generateWoodPile();
    }
    
    /**
     * 测试方法：检查配置是否正确
     */
    checkConfig() {
        const nodePos = this.node.worldPosition;
        console.log('=== 配置检查 ===');
        console.log('Wood Prefab:', this.woodPrefab ? '✅ 已设置' : '❌ 未设置');
        console.log('Wood Prefabs:', this.woodPrefabs.filter((prefab) => !!prefab).length);
        console.log('Spawn Area Points:', this.spawnAreaPoints.filter((node) => !!node).length);
        console.log('节点位置（生成中心）:', nodePos);
        console.log('Area Length:', this.areaLength);
        console.log('Area Width:', this.areaWidth);
        console.log('Wood Count:', this.woodCount);
        console.log('Max Height:', this.maxHeight);
        console.log('Wood Size:', this.woodSize);
        console.log('Random Rotation:', this.randomRotation);
        console.log('================');
    }
}

