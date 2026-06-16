import { _decorator, Component, Label, sys } from 'cc';
const { ccclass, property } = _decorator;

// 定义一个事件类型常量
export const GAME_EVENT = {
    GAME_OVER: 'game-over',
    SCORE_CHANGED: 'score-changed',
    CONSUME_COMPLETE: 'consume-complete'
};

@ccclass('GameManager')
export class GameManager extends Component {

    public static inst: GameManager = null;

    public coinRate: number = 1;

    private coinCount: number = 0;

    @property({ type: Label })
    public coinLabel: Label = null;

    protected onLoad(): void {
        GameManager.inst = this;
    }

    public addCoin(count: number){
        this.coinCount += count * this.coinRate;
        this.coinLabel.string = this.coinCount.toString();
    }

    public consumeCoin(count: number){
        this.coinCount -= count;
        this.coinLabel.string = this.coinCount.toString();
    }
}