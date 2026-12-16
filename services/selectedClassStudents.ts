// বেছে নেওয়া ক্লাসের সক্রিয় শিক্ষার্থী — হাজিরা/নম্বর এন্ট্রির তালিকা।
// ক্লাস বাছা না থাকলে খালি তালিকা, কখনো পুরো মাদরাসা নয়।
export function studentsInSelectedClass<T extends { status?: string; isFormer?: boolean; classLevel?: string }>(
  students: T[],
  selectedClass: string,
): T[] {
  if (!selectedClass) return [];
  return students.filter(s => s.status === 'Active' && !s.isFormer && s.classLevel === selectedClass);
}
