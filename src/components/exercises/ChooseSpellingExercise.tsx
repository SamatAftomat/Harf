"use client";

// Упражнение 4: выбор правильного написания. Русское слово → 2–3 арабских варианта.
type Props = {
  promptRu: string;
  options: string[];
  answer: string;
  selected: string | null;
  onSelect: (v: string) => void;
  checked: boolean;
};

export default function ChooseSpellingExercise({
  promptRu,
  options,
  answer,
  selected,
  onSelect,
  checked,
}: Props) {
  return (
    <div className="flex flex-col gap-5">
      <p className="text-muted text-sm">Выбери правильное написание</p>
      <div className="text-center text-2xl font-semibold py-2">{promptRu}</div>
      <div className="grid grid-cols-1 gap-3">
        {options.map((opt) => {
          const isSelected = selected === opt;
          const isCorrect = checked && opt === answer;
          const isWrong = checked && isSelected && opt !== answer;
          return (
            <button
              key={opt}
              disabled={checked}
              onClick={() => onSelect(opt)}
              className={[
                "tap option-card ar rounded-2xl border-2 px-4 py-3 text-3xl",
                isCorrect
                  ? "border-success bg-success/10 text-success"
                  : isWrong
                    ? "border-error bg-error/10 text-error"
                    : isSelected
                      ? "border-emerald-deep bg-emerald-deep/5"
                      : "border-black/10 bg-card hover:border-emerald-deep/40",
              ].join(" ")}
            >
              {opt}
            </button>
          );
        })}
      </div>
    </div>
  );
}
