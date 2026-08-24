export interface IEventPublisher {
  publish(exchange: string, routingKey: string, payload: any): Promise<void>;
}
