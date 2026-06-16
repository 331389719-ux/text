import { _decorator, Component, Node, Vec3, instantiate, Prefab, find, tween, Quat, Tween, AudioSource, HingeConstraint, RigidBody, Collider } from 'cc';
import { StoragePoint } from './StoragePoint';
const { ccclass, property } = _decorator;

/**
 * 资源管理器
 * 管理资源的取出、运输和存放
 */
@ccclass('ResourceManager')
export class ResourceManager {

    private static tweenDic: Map<Node, Tween<Node>> = new Map<Node, Tween<Node>>();

    public static tweenDicCoin: Map<Node, Tween<Node>> = new Map<Node, Tween<Node>>();

    public static async MoveResource(fromPoint: StoragePoint, toPoint: StoragePoint, loop: boolean = false, animationType: number = 2, rotation: Vec3 = Vec3.ZERO): Promise<void> {
        if (loop) {
            while (fromPoint.amount > 0 && toPoint.hasSpace(1)) {
                const resource = fromPoint.removeResource();
                // const resource = fromPoint.removeResourceWithAnimation(toPoint.node.position, 'bounce');
                // console.log('resource move', resource);
                // await new Promise(resolve => setTimeout(resolve, 300));
                toPoint.addResource(resource);
                console.log(`从${fromPoint.storageName}移动到${toPoint.storageName}，剩余资源数量：${fromPoint.amount}`);
                //等待1秒
                await new Promise(resolve => setTimeout(resolve, 10));
            }
        } else {
            const resource = fromPoint.removeResource(animationType);
            if(resource == null) return;

            const rb = resource.getComponent(RigidBody);
            const col = resource.getComponent(Collider);
            if(rb != null) rb.enabled = false;
            if(col != null) col.enabled = false;

            Tween.stopAllByTarget(resource);
            toPoint.addResource(resource, animationType, rotation);
        }
    }

    /**
     * 播放添加动画
     */
    public static playAddAnimation(woodNode: Node, onComplete?: () => void): void {
        // 从稍高的位置掉落
        const finalPos = woodNode.position.clone();
        woodNode.setPosition(finalPos.x, finalPos.y + 0.5, finalPos.z);
        
        // console.log('playAddAnimation', woodNode.position, finalPos);
        var tweenAnimation = tween(woodNode).to(0.1, { position: finalPos }, { easing: 'bounceOut' }).call(() =>{
            this.tweenDic.delete(woodNode);
            onComplete?.();
        });
        this.tweenDic.set(woodNode, tweenAnimation);
        tweenAnimation.start();
    }

    public static playAddAnimation2(resource: Node, targetPosition: Vec3, stackAreaNode: Node, onComplete: () => void): void {
        // 从高处掉落
        const heightPos = targetPosition.clone();
        heightPos.y += 3.0;
        
        // 掉落动画
        tween(resource)
            .to(0.3, { position: heightPos}, { easing: 'linear' })
            .call(() => {
                resource.rotation = new Quat(0, 0, 0, 1);
            })
            .to(0.5, { position: targetPosition }, {easing: 'bounceOut'
            }).call(() => {
                resource.setPosition(targetPosition);
                onComplete();
                stackAreaNode.getComponent(StoragePoint).playAudio();
                // var audioSource = stackAreaNode.getComponent(AudioSource);
                // if(audioSource != null) {
                //     audioSource.playOneShot(audioSource.clip);
                // }
                // this.tweenDic.delete(resource);
            })
            .start();

        // this.tweenDic.set(resource, tween);
        // tween.start();
    }

    public static playAddAnimation3(resource: Node, targetPosition: Vec3, stackAreaNode: Node, onComplete: () => void): void {
        if(this.tweenDic.has(resource))
            {
                this.tweenDic.get(resource).stop();
                this.tweenDic.delete(resource);
            }

        // 从更高处掉落
        const heightPos = targetPosition.clone();
        heightPos.y += 6.0;
        heightPos.z -= 1;
        
        // 添加随机的水平偏移，让掉落轨迹更自然
        const randomOffset = (Math.random() - 0.5) * 2.0;
        heightPos.x += randomOffset;
        heightPos.z += randomOffset;
        
        // 设置初始旋转为随机值，增加掉落的真实感
        const randomRotation = new Quat();
        randomRotation.set(
            Math.random() * 360, 
            Math.random() * 360, 
            Math.random() * 360
        );
        resource.setRotationFromEuler(randomRotation.x, randomRotation.y, randomRotation.z);
        
        // 夸张的掉落动画
        tween(resource)
            // 第一阶段：快速上升到高点，同时旋转
            .parallel(
                tween().to(0.3, { position: heightPos }, { easing: 'quadOut' }),
                tween().by(0.2, { eulerAngles: new Vec3(180, 360, 90) })
            )
            .call(() => {
                
            })
            .delay(0.06)
            
            .parallel(
                tween().to(0.6, { position: targetPosition }, { easing: 'bounceOut' }),
                tween().by(0.6, { eulerAngles: new Vec3(360, 180, 270) })
            )
            .call(() => {
                // 落地时重置旋转并播放音效
                resource.rotation = new Quat(0, 0, 0, 1);
                resource.setPosition(targetPosition);
                
                // 落地冲击效果：短暂放大再恢复
                const originalScale = resource.scale.clone();
                resource.setScale(originalScale.x * 1.3, originalScale.y * 0.7, originalScale.z * 1.3);
                
                tween(resource)
                    .to(0.15, { scale: originalScale }, { easing: 'elasticOut' })
                    .start();
                
                onComplete();
                
                stackAreaNode.getComponent(StoragePoint).playAudio();

                // var audioSource = stackAreaNode.getComponent(AudioSource);
                // if(audioSource != null) {
                //     audioSource.playOneShot(audioSource.clip);
                // }
            })
            .start();
    }

    public static playAddAnimation4(resource: Node, targetPosition: Vec3, stackAreaNode: Node, rotation: Vec3, onComplete: () => void, bezierHeight: number = 3): void {

        Tween.stopAllByTarget(resource);

        // 起点：物体当前位置
        const startPosition = resource.position.clone();
        
        // 控制点：起点和终点中间，向上和侧向偏移
        const controlPoint = new Vec3();
        Vec3.lerp(controlPoint, startPosition, targetPosition, 0.5);
        
        const distance = Vec3.distance(startPosition, targetPosition);
        controlPoint.y += Math.max(bezierHeight, distance * 0.6); // 向上偏移
        
        // 侧向偏移（可选）
        const direction = new Vec3();
        Vec3.subtract(direction, targetPosition, startPosition);
        const perpendicular = new Vec3(-direction.z, 0, direction.x);
        Vec3.normalize(perpendicular, perpendicular);
        Vec3.scaleAndAdd(controlPoint, controlPoint, perpendicular, distance * 0.2);
        
        // 贝塞尔曲线动画
        const duration = 0.3;
        const startTime = Date.now();
        
        tween(resource)
            .update(duration, () => {
                const elapsed = (Date.now() - startTime) / 1000;
                const t = Math.min(elapsed / duration, 1.0);
                
                const oneMinusT = 1 - t;
                const currentPos = new Vec3(
                    oneMinusT * oneMinusT * startPosition.x + 2 * oneMinusT * t * controlPoint.x + t * t * targetPosition.x,
                    oneMinusT * oneMinusT * startPosition.y + 2 * oneMinusT * t * controlPoint.y + t * t * targetPosition.y,
                    oneMinusT * oneMinusT * startPosition.z + 2 * oneMinusT * t * controlPoint.z + t * t * targetPosition.z
                );
                
                resource.setPosition(currentPos);
                
                // 旋转动画
                const anglex = rotation.x * t;
                const angley = rotation.y * t;
                const anglez = rotation.z * t;
                resource.setRotationFromEuler(anglex, angley, anglez);
            })
            .call(() => {
                resource.setParent(stackAreaNode, true);

                resource.setPosition(targetPosition);
                resource.rotation = new Quat(0, 0, 0, 1);
                
                var sp = stackAreaNode.getComponent(StoragePoint);
                if(sp == null)
                    sp = stackAreaNode.parent.getComponent(StoragePoint);

                sp?.playAudio();
            })
            .to(0.1, { scale: new Vec3(1.17, 1.17, 1.17) }, { easing: 'bounceOut' })
            .to(0.2, { scale: new Vec3(1.0, 1.0, 1.0) }, { easing: 'bounceOut' })
            .call(() => {
                onComplete();
            })
            .start();
    }

    public static playAddAnimation5(resource: Node, targetPosition: Vec3, stackAreaNode: Node, rotation: Vec3, onComplete: () => void): void {

        // 起点：物体当前位置
        const startPosition = resource.position.clone();
        const initScale = resource.scale.clone();
        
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

                // tween(resource)
                // .to(0.1, { scale: initScale.multiplyScalar(1.17)}, {easing: 'bounceOut'})
                // .to(0.2, { scale: initScale}, {easing: 'bounceOut'})
                // .call(() => {
                    onComplete();
                // })
                // .start();
                
                var sp = stackAreaNode.getComponent(StoragePoint);
                if(sp == null)
                    sp = stackAreaNode.parent.getComponent(StoragePoint);
                sp?.playAudio();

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

    public static playAddAnimation6(resource: Node, targetPosition: Vec3, rotation: Vec3, onComplete: () => void, height: number = 1.5, durationP: number = 0.3): void {
		// 起点、终点
		const startPosition = resource.position.clone();
		const endPosition = targetPosition.clone();

		// 水平分量（XZ）与总水平距离
		const startXZ = new Vec3(startPosition.x, 0, startPosition.z);
		const endXZ = new Vec3(endPosition.x, 0, endPosition.z);
		const dirXZ = new Vec3();
		Vec3.subtract(dirXZ, endXZ, startXZ);
		const distanceXZ = Vec3.len(dirXZ);
		if (distanceXZ > 0) {
			Vec3.normalize(dirXZ, dirXZ);
		} else {
			dirXZ.set(0, 0, 0);
		}

		// 动画时长
		const duration = durationP;
		const startTime = Date.now();

		// 竖直方向参数：给定顶点高度（相对起终点较高者 + height），求 v0y、ay
		const y0 = startPosition.y;
		const y1 = endPosition.y;
		const yPeak = Math.max(y0, y1) + Math.max(0.01, height); // 顶点高度
		const H = yPeak - y0; // 从起点到顶点的高度差（>0）
		const dy = y1 - y0;

		// v0y 取“较大根”，保证顶点出现在 [0, T) 内
		// v0y = (2/T) * ( H + sqrt(H*(H - dy)) )
		// ay = - v0y^2 / (2H)
		const T = duration;
		const sqrtTerm = Math.sqrt(Math.max(0, H * (H - dy)));
		const v0y = (2 / T) * (H + sqrtTerm);
		const ay = - (v0y * v0y) / (2 * Math.max(H, 1e-6));

		const updateKinematic = () => {
			const elapsed = (Date.now() - startTime) / 1000;
			let t = Math.min(elapsed, duration);
			const alpha = duration > 0 ? (t / duration) : 1;

			// XZ：匀速
			const moveXZ = distanceXZ * alpha;
			const curX = startPosition.x + dirXZ.x * moveXZ;
			const curZ = startPosition.z + dirXZ.z * moveXZ;

			// Y：恒加速度（先减速到顶点，再加速下落）
			const curY = y0 + v0y * t + 0.5 * ay * t * t;

			resource?.setPosition(curX, curY, curZ);

			// 旋转随进度线性插值
			const anglex = rotation.x * alpha;
			const angley = rotation.y * alpha;
			const anglez = rotation.z * alpha;
			resource.setRotationFromEuler(anglex, angley, anglez);
		};

		const tweenNode = tween(resource)
			.update(duration, () => {
				updateKinematic();
			})
			.call(() => {
				resource.setPosition(endPosition);
				resource.rotation = new Quat(0, 0, 0, 1);
			})
			.to(0.1, { scale: new Vec3(1.17, 1.17, 1.17) }, { easing: 'bounceOut' })
			.to(0.2, { scale: new Vec3(1.0, 1.0, 1.0) }, { easing: 'bounceOut' })
			.call(() => {
				resource.setPosition(endPosition);
				resource.rotation = new Quat(0, 0, 0, 1);
				onComplete && onComplete();
			});

        tweenNode.start();
	}

    /**
     * 播放带跳水式节奏的抛物线入库动画
     * @param resource 当前需要移动的资源节点
     * @param targetPosition 资源最终落点的局部坐标
     * @param stackAreaNode 资源落地后挂载到的堆叠区域节点
     * @param rotation 资源飞行过程中插值到的旋转角度
     * @param onComplete 动画全部结束后的回调
     * @param bezierHeight 抛物线控制点的最小抬升高度
     */
    public static playAddAnimation7(resource: Node, targetPosition: Vec3, stackAreaNode: Node, rotation: Vec3, onComplete: () => void, bezierHeight: number = 3): void {
        Tween.stopAllByTarget(resource);

        // 动画起点位置
        const startPosition = resource.position.clone();
        // 二阶贝塞尔曲线的控制点
        const controlPoint = new Vec3();
        Vec3.lerp(controlPoint, startPosition, targetPosition, 0.5);

        // 起点到终点的直线距离
        const distance = Vec3.distance(startPosition, targetPosition);
        controlPoint.y += Math.max(20, distance * 0.6);

        // 起点指向终点的方向向量
        const direction = new Vec3();
        Vec3.subtract(direction, targetPosition, startPosition);
        // direction 在水平面的垂直方向，用来给轨迹加侧向偏移
        const perpendicular = new Vec3(-direction.z, 0, direction.x);
        Vec3.normalize(perpendicular, perpendicular);
        Vec3.scaleAndAdd(controlPoint, controlPoint, perpendicular, distance * 0.2);

        // 整段飞行动画的总时长
        const duration = 0.5;

        // 用于求解贝塞尔曲线最高点对应参数 t 的分母
        const apexDenominator = startPosition.y - 2 * controlPoint.y + targetPosition.y;
        // 贝塞尔曲线最高点的大致参数位置
        let apexT = 0.5;
        if (Math.abs(apexDenominator) > 1e-6) {
            apexT = (startPosition.y - controlPoint.y) / apexDenominator;
        }
        apexT = Math.max(0.15, Math.min(apexT, 0.85));

        // 上升阶段占用的参数区间长度
        const ascendSpan = Math.max(0.01, apexT);
        // 下落阶段占用的参数区间长度
        const descendSpan = Math.max(0.01, 1 - apexT);
        // 上升段缓出强度，越大越接近顶点越慢
        const ascendExponent = 1.8;
        // 下落段缓入强度，越大越接近落点越快
        const descendExponent = 1.8;

        const getDiveProgress = (progress: number) => {
            // 限制在 0~1 之间的安全时间进度
            const clamped = Math.max(0, Math.min(progress, 1));

            if (clamped <= apexT) {
                // 当前处于上升阶段的归一化进度
                const phase = clamped / ascendSpan;
                // 上升阶段使用 easeOut，让越到顶点越慢
                const eased = 1 - Math.pow(1 - phase, ascendExponent);
                return apexT * eased;
            }

            // 当前处于下落阶段的归一化进度
            const phase = (clamped - apexT) / descendSpan;
            // 下落阶段使用 easeIn，让越往下越快
            const eased = Math.pow(phase, descendExponent);
            return apexT + (1 - apexT) * eased;
        };

        // 动画开始时的时间戳
        const startTime = Date.now();

        tween(resource)
            .update(duration, () => {
                // 已经飞行的秒数
                const elapsed = (Date.now() - startTime) / 1000;
                // 线性的时间进度
                const progress = Math.min(elapsed / duration, 1.0);
                // 经过跳水曲线映射后的贝塞尔参数
                const t = getDiveProgress(progress);

                // 贝塞尔公式中的 (1 - t)
                const oneMinusT = 1 - t;
                // 当前帧在贝塞尔曲线上的位置
                const currentPos = new Vec3(
                    oneMinusT * oneMinusT * startPosition.x + 2 * oneMinusT * t * controlPoint.x + t * t * targetPosition.x,
                    oneMinusT * oneMinusT * startPosition.y + 2 * oneMinusT * t * controlPoint.y + t * t * targetPosition.y,
                    oneMinusT * oneMinusT * startPosition.z + 2 * oneMinusT * t * controlPoint.z + t * t * targetPosition.z
                );

                resource.setPosition(currentPos);

                // 当前帧 x 轴旋转插值
                const anglex = rotation.x * t;
                // 当前帧 y 轴旋转插值
                const angley = rotation.y * t;
                // 当前帧 z 轴旋转插值
                const anglez = rotation.z * t;
                resource.setRotationFromEuler(anglex, angley, anglez);
            })
            .call(() => {
                resource.setParent(stackAreaNode, true);
                resource.setPosition(targetPosition);
                resource.rotation = new Quat(0, 0, 0, 1);

                // 落点所在的 StoragePoint 组件，用于播放入库音效
                var sp = stackAreaNode.getComponent(StoragePoint);
                if(sp == null)
                    sp = stackAreaNode.parent.getComponent(StoragePoint);

                sp?.playAudio();
            })
            .to(0.1, { scale: new Vec3(1.17, 1.17, 1.17) }, { easing: 'bounceOut' })
            .to(0.2, { scale: new Vec3(1.0, 1.0, 1.0) }, { easing: 'bounceOut' })
            .call(() => {
                onComplete();
            })
            .start();
    }


    /**
     * 播放移除动画
     */
    public static playRemoveAnimation(woodNode: Node, callback: () => void): void {
        const finalPos = new Vec3(woodNode.position.x, woodNode.position.y + 1, woodNode.position.z);
        
        tween(woodNode)
            .parallel(
                tween().to(0.3, { position: finalPos }),
                tween().to(0.3, { scale: new Vec3(0.1, 0.1, 0.1) })
            )
            .call(callback)
            .start();
    }
}
