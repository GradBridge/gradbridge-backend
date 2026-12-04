import { IsString, MaxLength, MinLength } from 'class-validator';

export class BodyDto {
  @IsString({ message: 'Please write a message.' }) @MinLength(1, { message: 'Please write a message.' }) @MaxLength(4000, { message: 'That message is too long.' })
  body: string;
}
export class QuestionDto {
  @IsString({ message: 'Please give your question a title.' }) @MinLength(1, { message: 'Please give your question a title.' }) @MaxLength(200)
  title: string;
  @IsString({ message: 'Please describe your question.' }) @MinLength(1, { message: 'Please describe your question.' }) @MaxLength(4000)
  body: string;
}
